import { DEGREES_RESOLUTION } from './const.js';

// 緯経線のみを描く ImageryProvider
export class GraticuleImageryProvider {
  constructor(opts = {}) {
    this.tilingScheme = new Cesium.WebMercatorTilingScheme();
    this.rectangle = this.tilingScheme.rectangle;
    this.tileWidth = opts.tileWidth ?? 256;
    this.tileHeight = opts.tileHeight ?? 256;
    this.minimumLevel = 0;
    this.maximumLevel = opts.maximumLevel ?? 28;
    this.ready = true;
    this.readyPromise = Promise.resolve(true);
    this.credit = undefined;
    this.hasAlphaChannel = true;
    this.lineColor = opts.lineColor ?? 'rgba(255,255,255,0.8)';
    this.targetPx = opts.targetPx ?? 72;
    this.hiDpi = opts.hiDpi ?? true;
    this.fixedStep = opts.fixedStep || null;
    this.debugFill = opts.debugFill ?? false;
    this.errorEvent = new Cesium.Event();
  }

  setFixedStep(step) {
    this.fixedStep = step
                   ? { dLon: step.dLon, dLat: step.dLat }
                   : null;
  }

  getTileCredits() {
    return undefined;
  }

  requestImage(x, y, level) {
    const rect  = this.tilingScheme.tileXYToRectangle(x, y, level);
    const w = this.tileWidth;
    const h = this.tileHeight;
    const scale = this.hiDpi
                ? (window.devicePixelRatio || 1)
                : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    if (this.debugFill) {
      ctx.fillStyle = 'rgba(255, 0, 0, 0.06)';
      ctx.fillRect(0, 0, w, h);
    }
    // Mercator 射影でタイル内の緯度から Y 変換を線形に扱う
    const proj = this.tilingScheme.projection;
    const southY = proj.project(new Cesium.Cartographic(0, rect.south)).y;
    const northY = proj.project(new Cesium.Cartographic(0, rect.north)).y;
    const lonToX = (lonRad) => ((lonRad - rect.west) / (rect.east - rect.west)) * w;
    const latToY = (latRad) => {
      const yy = proj.project(new Cesium.Cartographic(0, latRad)).y;
      const t  = (yy - southY) / (northY - southY);
      return (1 - t) * h; // canvas 座標に合わせ反転
    };
    // 刻みの決定
    let dLon, dLat;
    if (this.fixedStep) {
      dLon = this.fixedStep.dLon;
      dLat = this.fixedStep.dLat;
    } else {
      const chooseStep = (pxFunc) => {
        for (const s of DEGREES_RESOLUTION) {
          if (pxFunc(s) >= this.targetPx) {
            return Cesium.Math.toRadians(s);
          }
        }
        return Cesium.Math.toRadians(DEGREES_RESOLUTION[DEGREES_RESOLUTION.length - 1]);
      };
      const midLat = (rect.south + rect.north) / 2;
      dLat = chooseStep((s) => Math.abs(latToY(midLat + Cesium.Math.toRadians(s)) - latToY(midLat)));
      dLon = chooseStep((s) => Math.abs(lonToX(rect.west + Cesium.Math.toRadians(s)) - lonToX(rect.west)));
    }
    const firstLat = Math.ceil(rect.south / dLat) * dLat;
    const lastLat = Math.floor(rect.north / dLat) * dLat;
    const firstLon = Math.ceil(rect.west / dLon) * dLon;
    const lastLon = Math.floor(rect.east / dLon) * dLon;
    // グリッド描画
    ctx.strokeStyle = this.lineColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    // 経線
    for (let lon = firstLon; lon <= lastLon + 1e-15; lon += dLon) {
      const xpx = Math.round(lonToX(lon)) + 0.5;
      ctx.moveTo(xpx, -1);
      ctx.lineTo(xpx, h + 1);
    }
    // 緯線
    for (let lat = firstLat; lat <= lastLat + 1e-15; lat += dLat) {
      const ypx = Math.round(latToY(lat)) + 0.5;
      ctx.moveTo(-1, ypx);
      ctx.lineTo(w + 1, ypx);
    }
    ctx.stroke();
    return Promise.resolve(canvas);
  }
}