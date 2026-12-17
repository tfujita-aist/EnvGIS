import { GraticuleImageryProvider } from './graticule.js';
import { overlayGraticuleLabels } from './labels.js';

// Cesium.Viewer の生成
// 緯度経度グリッド （線 ＋ ラベル） の制御
// XY タイル座標グリッドの制御、
// sites.geojson のロード
// クリック通知などをまとめたモジュール。
export function createCesiumViewer(mapRoot, options = {}) {
  const {
    onMouseMove,
    changeThreshold = {
      deg: 0.00001,
      height: 0.1
    }
  } = options;
  const viewer = new Cesium.Viewer(mapRoot, {
    terrain: Cesium.Terrain.fromWorldTerrain(),
    timeline: false,
    animation: false,
    geocoder: false,
    homeButton: true,
    sceneModePicker: true,
    baseLayerPicker: true,
    navigationHelpButton: false,
    fullscreenButton: true,
    infoBox: false,
    selectionIndicator: false
  });
  const scene = viewer.scene;
  const camera = viewer.camera;
  const ellipsoid = scene.globe.ellipsoid;
  scene.globe.depthTestAgainstTerrain = false;
  scene.postProcessStages.fxaa.enabled = true;
  if ('msaaSamples' in scene) {
    scene.msaaSamples = 4;  // WebGL2 のみ有効
  }
  scene.requestRender();  // 初回の強制レンダ

  // ---------------------------------
  // ----- マウスポインタ座標リードアウト -----
  // ---------------------------------
  function pickCartographic(winPos) {
    const ray = camera.getPickRay(winPos);  // 地形を考慮して pick
    if (ray) {
      const cartesianOnTerrain = scene.globe.pick(ray, scene);
      if (cartesianOnTerrain) {
        return Cesium.Cartographic.fromCartesian(cartesianOnTerrain);
      }
    }
    // 地形が取れないときは楕円体へフォールバック
    const ell = camera.pickEllipsoid(winPos, ellipsoid);
    if (ell) {
      const c = Cesium.Cartographic.fromCartesian(ell);
      // 地形がロード済みなら実標高を補完 （未ロード時は undefined）
      const h = scene.globe.getHeight(new Cesium.Cartographic(c.longitude, c.latitude));
      if (Number.isFinite(h)) {
        c.height = h;
      }
      return c;
    }
    return null;
  }

  function hasSignificantChange(prev, next) {
    if (!prev || !prev.valid) {
      return true;
    }
    if (!next || !next.valid) {
      return true;
    }
    const dLat = Math.abs(prev.latitude - next.latitude);
    const dLon = Math.abs(prev.longitude - next.longitude);
    const dHt = (Number.isFinite(prev.height) && Number.isFinite(next.height))
              ? Math.abs(prev.height - next.height)
              : (prev.height !== next.height ? Infinity : 0);
    return dLat >= changeThreshold.deg
        || dLon >= changeThreshold.deg
        || dHt >= changeThreshold.height;
  }

  function notifyMousePosition(pos) {
    try {
      if (typeof onMouseMove === 'function') {
        onMouseMove({ ...pos });
      }
    } catch (e) {
      console.warn('onMouseMove handler threw', e); // 呼び出し先の例外で破綻させない
    }
  }

  const canvas = scene.canvas;
  let rafId = 0;
  let lastClient = null;
  let lastNotified = { valid: false };

  function updateReadout() {
    rafId = 0;
    if (!lastClient) {
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const winPos = new Cesium.Cartesian2(lastClient.x - rect.left, lastClient.y - rect.top);
    const carto = pickCartographic(winPos);
    const next = {
      latitude: undefined,
      longitude: undefined,
      height: undefined,
      valid: false
    };
    if (carto) {
      next.latitude = Cesium.Math.toDegrees(carto.latitude);
      next.longitude = Cesium.Math.toDegrees(carto.longitude);
      next.height = Number.isFinite(carto.height) ? carto.height : undefined;
      next.valid = true;
    }
    if (hasSignificantChange(lastNotified, next)) {
      lastNotified = { ...next };
      notifyMousePosition(next);
    }
  }

  function scheduleUpdate(e) {
    lastClient = {
      x: e.clientX,
      y: e.clientY
    };
    if (!rafId) {
      rafId = requestAnimationFrame(updateReadout);
    }
  }

  canvas.addEventListener('pointermove', scheduleUpdate);

  // ------------------------
  // ----- 緯度経度グリッド -----
  // ------------------------
  let latlonLayer = null;
  let latlonProvider = null;
  let currentStep = null;

  const labels = overlayGraticuleLabels(viewer, {
    onStepChange(step) {
      // 線のタイル側も同じ刻みに合わせ直す
      if (latlonLayer
          && (!currentStep
              || Math.abs(step.dLon - currentStep.dLon) > 1e-12
              || Math.abs(step.dLat - currentStep.dLat) > 1e-12)) {
        currentStep = step;
        buildLatLonLayer(currentStep);
        scene.requestRender();
      }
    }
  });

  camera.changed.addEventListener(() => {
    // ラベルが表示中ならレンダを要求して追従させる
    labels.getCurrentStep() && scene.requestRender();
  });

  function buildLatLonLayer(step) {
    // 既存レイヤがあれば削除 （キャッシュ破棄）
    if (latlonLayer) {
      try {
        viewer.imageryLayers.remove(latlonLayer, true);
      } catch {
      }
      latlonLayer = null;
      latlonProvider = null;
    }
    latlonProvider = new GraticuleImageryProvider({
      maximumLevel: 28,
      lineColor: 'rgba(255,255,255,0.85)',
      targetPx: 72,
      hiDpi: true,
      debugFill: false,
      fixedStep: step // ラベルと同じ刻みを設定
    });
    latlonLayer = viewer.imageryLayers.addImageryProvider(latlonProvider);
    viewer.imageryLayers.raiseToTop(latlonLayer);
  }

  function setLatLonGrid(on) {
    if (on && !latlonLayer) {
      // 現在のビューから刻みを計算し、線レイヤを作る
      const step = labels.computeStepForView();
      currentStep = step ? { dLon: step.dLon, dLat: step.dLat } : null;
      if (currentStep) {
        buildLatLonLayer(currentStep);
      }
      // ラベル開始
      labels.start();
      labels.drawNow();
      scene.requestRender();
    } else if (!on && latlonLayer) {
      try {
        viewer.imageryLayers.remove(latlonLayer, false);
      } catch {
      }
      latlonLayer = null;
      latlonProvider = null;
      labels.stop();
    }
  }

  // ----------------------------
  // ----- XY タイル座標グリッド -----
  // ----------------------------
  let tileLayer = null;

  function setXYGrid(on) {
    if (on && !tileLayer) {
      tileLayer = viewer.imageryLayers.addImageryProvider(new Cesium.TileCoordinatesImageryProvider());
      tileLayer.alpha = 0.85;
    } else if (!on && tileLayer) {
      try {
        viewer.imageryLayers.remove(tileLayer, false);
      } catch {
      }
      tileLayer = null;
    }
  }

  function onResize() {
    try {
      if (viewer && typeof viewer.resize === 'function') {
        viewer.resize();
      } else if (viewer && viewer.scene && typeof viewer.scene.requestRender === 'function') {
        viewer.scene.requestRender();
      }
    } catch {
    }
  }

  return {
    viewer,
    setLatLonGrid,
    setXYGrid,
    resize() {
      onResize();
    },
    destroy() {
      try {
        if (rafId) {
          cancelAnimationFrame(rafId);
        }
      } catch {
      }
      try {
        canvas.removeEventListener('pointermove', scheduleUpdate);
      } catch {
      }
      try {
        labels.stop();
      } catch {
      }
      try {
        latlonLayer && viewer.imageryLayers.remove(latlonLayer, false);
      } catch {
      }
      try {
        tileLayer && viewer.imageryLayers.remove(tileLayer, false);
      } catch {
      }
      try {
        if (viewer && !viewer.isDestroyed()) {
          viewer.destroy();
        }
      } catch {
      }
    }
  };
}