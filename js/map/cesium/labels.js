import { DEGREES_RESOLUTION } from './const.js';
import { deg2dms } from '../util.js';

// ビュー上に透明 Canvas を重ね、緯度経度のラベルだけを描く
// 刻み計算はここで行い、変更があれば onStepChange で通知して
// 線のタイル （GraticuleImageryProvider） 側の刻みを同期させる
export function overlayGraticuleLabels(viewer, opts = {}) {
  const scene = viewer.scene;
  const camera = viewer.camera;
  const ellipsoid = scene.globe.ellipsoid;
  // オーバーレイ Canvas
  const labelCanvas = document.createElement('canvas');
  labelCanvas.style.cssText = 'position:absolute; left:0; top:0; pointer-events:none; display:none; z-index:10000;';
  const overlayParent = scene.canvas.parentElement;
  if (getComputedStyle(overlayParent).position === 'static') {
    overlayParent.style.position = 'relative';
  }
  overlayParent.appendChild(labelCanvas);
  const lctx = labelCanvas.getContext('2d', { alpha: true });

  function resizeLabelCanvas() {
    const c = scene.canvas;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth || 1;
    const h = c.clientHeight || 1;
    labelCanvas.width  = Math.floor(w * dpr);
    labelCanvas.height = Math.floor(h * dpr);
    labelCanvas.style.width  = w + 'px';
    labelCanvas.style.height = h + 'px';
    lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  const ro = new ResizeObserver(resizeLabelCanvas);

  // ---------- helpers ----------
  // 画面座標変換
  function toWindow(cartesian) {
    const ST = Cesium.SceneTransforms;
    if (ST && typeof ST.wgs84ToWindowCoordinates === 'function') {
      return ST.wgs84ToWindowCoordinates(scene, cartesian);
    }
    if (ST && typeof ST.worldToWindowCoordinates === 'function') {
      return ST.worldToWindowCoordinates(scene, cartesian);
    }
    if (ST && typeof ST.worldToDrawingBufferCoordinates === 'function') {
      // drawingBuffer 座標から CSS ピクセルへ変換
      const p = ST.worldToDrawingBufferCoordinates(scene, cartesian);
      if (!p) {
        return undefined;
      }
      const sx = scene.canvas.clientWidth / scene.drawingBufferWidth;
      const sy = scene.canvas.clientHeight / scene.drawingBufferHeight;
      return new Cesium.Cartesian2(p.x * sx, p.y * sy);
    }
    return undefined;
  }

  // 指定した経緯度の地表面 (地形があればその高さ) にある座標をスクリーン座標へ変換
  function toWindowOnSurface(lonRad, latRad) {
    const carto = new Cesium.Cartographic(lonRad, latRad);
    let h = scene.globe.getHeight(carto);
    if (h == null || !isFinite(h)) {
      h = 0.0;
    }
    const pos = Cesium.Cartesian3.fromRadians(lonRad, latRad, h);
    return toWindow(pos);
  }

  function getExtentView() {
    const rect = camera.computeViewRectangle(ellipsoid);
    if (rect) {
      return rect;
    }
    const c = scene.canvas;
    const w = c.clientWidth;
    const h = c.clientHeight;
    const corners = [
      camera.pickEllipsoid(new Cesium.Cartesian2(0, 0), ellipsoid),
      camera.pickEllipsoid(new Cesium.Cartesian2(w, 0), ellipsoid),
      camera.pickEllipsoid(new Cesium.Cartesian2(0, h), ellipsoid),
      camera.pickEllipsoid(new Cesium.Cartesian2(w, h), ellipsoid)
    ];
    if (corners.some(p => !p)) {
      return Cesium.Rectangle.MAX_VALUE;
    }
    return Cesium.Rectangle.fromCartographicArray(
             ellipsoid.cartesianArrayToCartographicArray(corners));
  }

  function viewportCenterCartographic() {
    const c = scene.canvas;
    const p = new Cesium.Cartesian2((c.clientWidth / 2) | 0, (c.clientHeight / 2) | 0);
    const hit = camera.pickEllipsoid(p, ellipsoid);
    return hit ? Cesium.Cartographic.fromCartesian(hit) : new Cesium.Cartographic(0, 0, 0);
  }

  function calcGridForView(rect) {
    let west = rect.west;
    let east = rect.east;
    if (west > east) {
      east += Cesium.Math.TWO_PI;
    }
    const proj = new Cesium.WebMercatorProjection(ellipsoid);
    const c = scene.canvas;
    const southY = proj.project(new Cesium.Cartographic(0, rect.south)).y;
    const northY = proj.project(new Cesium.Cartographic(0, rect.north)).y;
    const lonToX = (lonRad) => ((lonRad - west) / (east - west)) * c.clientWidth;
    const latToY = (latRad) => {
      const yy = proj.project(new Cesium.Cartographic(0, latRad)).y;
      const t  = (yy - southY) / (northY - southY);
      return (1 - t) * c.clientHeight;
    };
    const chooseStep = (pxFunc) => {
      for (const s of DEGREES_RESOLUTION) {
        if (pxFunc(s) >= 72) {
          return Cesium.Math.toRadians(s);
        }
      }
      return Cesium.Math.toRadians(DEGREES_RESOLUTION[DEGREES_RESOLUTION.length - 1]);
    };
    const midLat = (rect.south + rect.north) / 2;
    const dLat = chooseStep((s) => Math.abs(latToY(midLat + Cesium.Math.toRadians(s)) - latToY(midLat)));
    const dLon = chooseStep((s) => Math.abs(lonToX(west + Cesium.Math.toRadians(s)) - lonToX(west)));
    const firstLat = Math.ceil(rect.south / dLat) * dLat;
    const lastLat = Math.floor(rect.north / dLat) * dLat;
    const firstLon = Math.ceil(west / dLon) * dLon;
    const lastLon = Math.floor(east / dLon) * dLon;
    return {
      dLon,
      dLat,
      firstLon,
      lastLon,
      firstLat,
      lastLat
    };
  }

  // 直近の刻み （線レイヤと揃えるために公開）
  let currentStep = null;
  const stepsEqual = (a, b) => a && b && Math.abs(a.dLon - b.dLon) < 1e-12 && Math.abs(a.dLat - b.dLat) < 1e-12;

  function draw() {
    const ctrCC = viewportCenterCartographic();
    if (!ctrCC) {
      return;
    }
    let rect = getExtentView();
    if (rect === Cesium.Rectangle.MAX_VALUE) {
      return;
    }
    // 線と同じ刻み・位相を取得
    const {
      dLon,
      dLat,
      firstLon,
      lastLon,
      firstLat,
      lastLat
    } = calcGridForView(rect);
    // 刻みが変化したら通知 （線レイヤ再作成）
    const newStep = { dLon, dLat };
    if (!stepsEqual(currentStep, newStep)) {
      currentStep = newStep;
      opts.onStepChange && opts.onStepChange(currentStep);
    }
    lctx.clearRect(0, 0, labelCanvas.width, labelCanvas.height);
    lctx.font = '13px system-ui, sans-serif';
    lctx.textAlign = 'center';
    lctx.textBaseline = 'middle';
    lctx.lineWidth = 2;
    lctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
    lctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
    // 緯度ラベル (画面中央の経度上に表示)
    for (let lat = firstLat; lat <= lastLat + 1e-15; lat += dLat) {
      const p = toWindowOnSurface(ctrCC.longitude, lat);
      if (!p) {
        continue;
      }
      const y = (p.y | 0) - 8;
      const text = deg2dms(Cesium.Math.toDegrees(lat), true);
      lctx.strokeText(text, p.x | 0, y);
      lctx.fillText(text, p.x | 0, y);
    }
    // 経度ラベル (画面中央の緯度上に表示)
    for (let lon = firstLon; lon <= lastLon + 1e-15; lon += dLon) {
      const p = toWindowOnSurface(lon, ctrCC.latitude);
      if (!p) {
        continue;
      }
      const y = (p.y | 0) + 14;
      const text = deg2dms(Cesium.Math.toDegrees(lon), false);
      lctx.strokeText(text, p.x | 0, y);
      lctx.fillText(text, p.x | 0, y);
    }
  }

  let labelRenderCb = null;
  const FRAME_MS = 33; // 30fps 上限
  let lastDrawMs = 0;

  function start() {
    if (labelRenderCb) {
      return;
    }
    labelCanvas.style.display = '';
    resizeLabelCanvas();
    ro.observe(overlayParent);
    labelRenderCb = () => {
      const now = performance.now();
      if (now - lastDrawMs < FRAME_MS) {
        return;
      }
      lastDrawMs = now;
      draw();
    };
    scene.postRender.addEventListener(labelRenderCb);
    // 初回はレンダ後に必ず1回描く
    const once = () => {
      draw();
      scene.postRender.removeEventListener(once);
    };
    scene.postRender.addEventListener(once);
    scene.requestRender();
  }

  function stop() {
    if (!labelRenderCb) {
      return;
    }
    scene.postRender.removeEventListener(labelRenderCb);
    labelRenderCb = null;
    labelCanvas.style.display = 'none';
    lctx.clearRect(0, 0, labelCanvas.width, labelCanvas.height);
    try {
      ro.unobserve(overlayParent);
    } catch {
    }
  }

  return {
    start,
    stop,
    drawNow: draw,
    getCurrentStep: () => currentStep,
    computeStepForView: () => {
      const rect = camera.computeViewRectangle(ellipsoid) || Cesium.Rectangle.MAX_VALUE;
      if (rect === Cesium.Rectangle.MAX_VALUE) {
        return null;
      }
      return calcGridForView(rect);
    },
    _canvas: labelCanvas  // デバッグ用
  };
}