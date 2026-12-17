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
  let stepChangedSinceLastReload = false;

  const labels = overlayGraticuleLabels(viewer, {
    onStepChange(step) {
      currentStep = step;
      if (!latlonLayer) {
        // 初回 ON 直後などで作られていなければ作る
        buildLatLonLayer(currentStep);
        scene.requestRender();
        return;
      }
      // 既にあるなら刻みだけ更新
      latlonProvider?.setFixedStep?.(step);
      stepChangedSinceLastReload = true;  // 後で作り直す様にフラグを立てる
      scene.requestRender();
    }
  });

  const onCamChanged = () => {
    if (labels.getCurrentStep()) {
      scene.requestRender();
    }
  };
  camera.changed.addEventListener(onCamChanged);

  const onCamMoveEnd = () => {
    if (!latlonLayer) {
      return;
    }
    if (stepChangedSinceLastReload) {
      buildLatLonLayer(currentStep);  // 作り直し （Cesium の内部キャッシュも破棄）
      stepChangedSinceLastReload = false;
    } else {
      latlonProvider?.invalidate?.(); // 刻み不変なら再描画だけ
    }
    labels.drawNow(); // 刻みを再計算して通知
    scene.requestRender();
  };
  camera.moveEnd.addEventListener(onCamMoveEnd);

  const onMorph = () => {
    if (!labels.getCurrentStep()) {
      return;
    }
    buildLatLonLayer(currentStep);
    labels.drawNow(); // モード切替直後に刻みを再計算して通知
    scene.requestRender();
  };
  scene.morphComplete.addEventListener(onMorph);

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
    const scheme = viewer.scene.mode === Cesium.SceneMode.SCENE2D
                 ? new Cesium.GeographicTilingScheme()
                 : new Cesium.WebMercatorTilingScheme();
    latlonProvider = new GraticuleImageryProvider({
      tilingScheme: scheme,
      rectangle: scheme.rectangle,
      maximumLevel: 28,
      lineColor: 'rgba(255,255,255,0.85)',
      lineWidth: 1,
      hiDpi: true,
      targetPx: 72,
      fixedStep: step,  // ラベルと同じ刻みを設定
      debugFill: false
    });
    latlonLayer = viewer.imageryLayers.addImageryProvider(latlonProvider);
    // 常に最前面に固定
    if ('zIndex' in latlonLayer) {
      latlonLayer.zIndex = 10000; // 新しい Cesium 対応
    } else {
      viewer.imageryLayers.raiseToTop(latlonLayer); // 古い Cesium 対応
    }
    latlonLayer.alpha = 0.85;
    latlonLayer.show = true;
    viewer.scene.requestRender();
  }

  function setLatLonGrid(on) {
    if (on && !latlonLayer) {
      // 現在のビューから刻みを計算し、線レイヤを作る
      const step = labels.computeStepForView();
      currentStep = step
                  ? { dLon: step.dLon, dLat: step.dLat }
                  : null;
      buildLatLonLayer(currentStep);  // step が null の場合でも、プロバイダは自身で刻みを決められるので必ず作る
      labels.start();
      labels.drawNow();
      scene.requestRender();
    } else if (!on) {
      // OFF 時は、レイヤ有無に関係なく必ずラベルを止める
      try {
        labels.stop();
      } catch {
      }
      // 線レイヤがあれば消す
      if (latlonLayer) {
        try {
          viewer.imageryLayers.remove(latlonLayer, false);
        } catch {
        }
        latlonLayer = null;
        latlonProvider = null;
      }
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
        scene.morphComplete.removeEventListener(onMorph);
      } catch {
      }
      try {
        camera.moveEnd.removeEventListener(onCamMoveEnd);
      } catch {
      }
      try {
        camera.changed.removeEventListener(onCamChanged);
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