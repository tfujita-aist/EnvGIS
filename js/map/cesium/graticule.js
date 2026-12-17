import { DEGREES_RESOLUTION } from './const.js';

export class GraticuleImageryProvider {
  constructor(opts = {}) {
    this._tilingScheme = opts.tilingScheme || new Cesium.GeographicTilingScheme();
    this._rectangle = opts.rectangle || this._tilingScheme.rectangle;
    this._tileWidth = opts.tileWidth ?? 256;
    this._tileHeight = opts.tileHeight ?? 256;
    this._minimumLevel = opts.minimumLevel ?? 0;
    this._maximumLevel = opts.maximumLevel ?? 28;
    this._ready = true;
    this._readyPromise = Promise.resolve(true);
    this._credit = undefined;
    this._hasAlphaChannel = true;
    this._lineColor = opts.lineColor ?? 'rgba(255,255,255,0.85)';
    this._lineWidth = opts.lineWidth ?? 1;
    this._hiDpi = opts.hiDpi ?? true;
    this._targetPx = opts.targetPx ?? 72;
    this._fixedStep = opts.fixedStep || null;
    this._maxLinesPerTile = opts.maxLinesPerTile ?? 64; // 白っぽさ防止
    this._debugFill = opts.debugFill ?? false;
    this._errorEvent = new Cesium.Event();
    this._cache = new Map();  // タイルのキャッシュ
    this._version = 0;  // タイルキーの世代管理用
  }
  get tilingScheme() {
    return this._tilingScheme;
  }
  get rectangle() {
    return this._rectangle;
  }
  get tileWidth() {
    return this._tileWidth;
  }
  get tileHeight() {
    return this._tileHeight;
  }
  get minimumLevel() {
    return this._minimumLevel;
  }
  get maximumLevel() {
    return this._maximumLevel;
  }
  get ready() {
    return this._ready;
  }
  get readyPromise() {
    return this._readyPromise;
  }
  get hasAlphaChannel() {
    return this._hasAlphaChannel;
  }
  get errorEvent() {
    return this._errorEvent;
  }
  getTileCredits() {
    return this._credit;
  }
  setFixedStep(step){
    this._fixedStep = step
                    ? { dLon: step.dLon, dLat: step.dLat }
                    : null;
    this._cache.clear();
  }
  _chooseStep(rect) {
    const proj = this._tilingScheme.projection;
    const w = this._tileWidth;
    const h = this._tileHeight;
    const southY = proj.project(new Cesium.Cartographic(0, rect.south)).y;
    const northY = proj.project(new Cesium.Cartographic(0, rect.north)).y;
    const lonToX = lon => ((lon - rect.west) / (rect.east - rect.west)) * w;
    const latToY = lat => {
      const yy = proj.project(new Cesium.Cartographic(0, lat)).y;
      const t = (yy - southY) / (northY - southY);
      return (1 - t) * h;
    };
    const pick = (pxFn) => {
      for (const s of DEGREES_RESOLUTION) {
        if (pxFn(s) >= this._targetPx) {
          return Cesium.Math.toRadians(s);
        }
      }
      return Cesium.Math.toRadians(DEGREES_RESOLUTION[DEGREES_RESOLUTION.length - 1]);
    };
    const midLat = (rect.south + rect.north) / 2;
    const dLat = pick((s) => Math.abs(latToY(midLat + Cesium.Math.toRadians(s)) - latToY(midLat)));
    const dLon = pick((s) => Math.abs(lonToX(rect.west + Cesium.Math.toRadians(s)) - lonToX(rect.west)));
    return { dLon, dLat };
  }
  _fitStep(rect, base) {
    // 1タイル内の線本数を上限に抑える
    let { dLon, dLat } = base;
    const lonSpan = Math.max(1e-12, rect.east - rect.west);
    const latSpan = Math.max(1e-12, rect.north - rect.south);
    const needLon = Math.ceil(lonSpan / dLon) + 1;
    const needLat = Math.ceil(latSpan / dLat) + 1;
    const mulLon = Math.max(1, Math.ceil(needLon / this._maxLinesPerTile));
    const mulLat = Math.max(1, Math.ceil(needLat / this._maxLinesPerTile));
    return { dLon: dLon * mulLon, dLat: dLat * mulLat };
  }
  _draw(rect) {
    const w = this._tileWidth;
    const h = this._tileHeight;
    const s = this._hiDpi ? (window.devicePixelRatio || 1) : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * s);
    canvas.height = Math.round(h * s);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(s, 0, 0, s, 0, 0);
    if (this._debugFill) {
      ctx.fillStyle = 'rgba(255, 0, 0, 0.06)';
      ctx.fillRect(0, 0, w, h);
    }
    // 緯度経度から XY 変換
    const proj = this._tilingScheme.projection;
    const southY = proj.project(new Cesium.Cartographic(0, rect.south)).y;
    const northY = proj.project(new Cesium.Cartographic(0, rect.north)).y;
    const lonToX = (lon) => ((lon - rect.west) / (rect.east - rect.west)) * w;
    const latToY = (lat) => {
      const yy = proj.project(new Cesium.Cartographic(0, lat)).y;
      const t = (yy - southY) / (northY - southY);
      return (1 - t) * h; // canvas 座標に合わせ反転
    };
    // 刻みの決定
    const base = this._fixedStep || this._chooseStep(rect);
    const { dLon, dLat } = this._fitStep(rect, base);
    const EPS = 1e-12;  // 丸め誤差で線ゼロを避けるための微小 ε
    const firstLon = Math.ceil((rect.west - EPS) / dLon) * dLon;
    const lastLon = Math.floor((rect.east + EPS) / dLon) * dLon;
    const firstLat = Math.ceil((rect.south - EPS) / dLat) * dLat;
    const lastLat = Math.floor((rect.north + EPS) / dLat) * dLat;
    // グリッド描画
    ctx.strokeStyle = this._lineColor;
    ctx.lineWidth = this._lineWidth;
    ctx.beginPath();
    let drawn = false;
    for (let lon = firstLon; lon <= lastLon + 1e-15; lon += dLon) {
      const x = Math.round(lonToX(lon)) + 0.5;
      ctx.moveTo(x, -1);
      ctx.lineTo(x, h + 1);
      drawn = true;
    }
    for (let lat = firstLat; lat <= lastLat + 1e-15; lat += dLat) {
      const y = Math.round(latToY(lat)) + 0.5;
      ctx.moveTo(-1, y);
      ctx.lineTo(w + 1, y);
      drawn = true;
    }
    if (!drawn) { // 1本も線が引けなかった場合は中央に補助線 （完全透明タイルを避ける）
      const cx = Math.round(w / 2) + 0.5;
      const cy = Math.round(h / 2) + 0.5;
      ctx.moveTo(cx, -1);
      ctx.lineTo(cx, h + 1);
      ctx.moveTo(-1, cy);
      ctx.lineTo(w + 1, cy);
    }
    ctx.stroke();
    return canvas;
  }
  invalidate() {
    this._cache.clear();
    this._version = (this._version + 1) % 1e9;
  }
  requestImage(x, y, level, request) {
    const ts = this._tilingScheme;
    const nx = ts.getNumberOfXTilesAtLevel(level);
    const ny = ts.getNumberOfYTilesAtLevel(level);
    if (level < this._minimumLevel || level > this._maximumLevel || x < 0 || y < 0 || x >= nx || y >= ny) {
      return undefined;
    }
    const stepKey = this._fixedStep
                  ? `${this._fixedStep.dLon.toPrecision(6)},${this._fixedStep.dLat.toPrecision(6)}`
                  : 'auto';
    const key = `${level}/${x}/${y}/${stepKey}/${this._tilingScheme.constructor.name}/v${this._version}`;
    const cached = this._cache.get(key);
    if (cached) {
      return Promise.resolve(cached);
    }
    const rect = this._tilingScheme.tileXYToRectangle(x, y, level);
    if (!rect) {
      return undefined;
    }
    const canvas = this._draw(rect);
    if (this._cache.size > 256) {
      this._cache.clear();
    }
    this._cache.set(key, canvas);
    return Promise.resolve(canvas);
  }
  pickFeatures(x, y, level, longitude, latitude) {
    return undefined;
  }
}