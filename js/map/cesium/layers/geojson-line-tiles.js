// js/map/cesium/layers/geojson-line-tiles.js
import { GeoJSONLayerBase } from './geojson-base.js';

/**
 * タイル化GeoJSON（LineString/MultiLineString）を {z}/{x}/{y}.geojson で読み込むレイヤ
 * Cesium の GeoJsonDataSource は使わず、常に CustomDataSource へ手組みで追加する。
 */
export class LineGeoJSONTileLayer extends GeoJSONLayerBase {
  constructor(viewer, opts = {}) {
    super(viewer, opts);

    this._enabled = (opts.visible !== false);
    this._tileCache = new Map(); // key "z/x/y" -> { ds, promise, lastUsed }
    this._lastTilesWanted = new Set();

    this._postRenderHooked = false;
    this._onPostRender = null;

    this._lastCam = null;
    this._lastUpdateAt = 0;
    this._lastStyleKey = null;

    this.options = Object.assign({
      urlTemplate: null,
      minZoom: 6,
      maxZoom: 13,
      tileBuffer: 0,
      maxTiles: 250,
      requestThrottleMs: 120,

      // スタイル
      color: '#38bdf8',
      width: 2,
      clampToGround: false,
      getColor: null,
      getWidth: null,
      widthByHeight: null,
      visibleHeightRange: null,
      visible: true,

      // 高度→ズーム換算
      zoomByHeight: { stops: [
        [30_000_000, 4],
        [15_000_000, 5],
        [ 8_000_000, 6],
        [ 4_000_000, 7],
        [ 2_000_000, 8],
        [ 1_000_000, 9],
        [   500_000,10],
        [   250_000,11],
        [   120_000,12],
        [    60_000,13]
      ]}
    }, opts);

    if (!this.options.urlTemplate) {
      throw new Error('[LineGeoJSONTileLayer] options.urlTemplate is required.');
    }
  }

  setVisible(v) {
    this._enabled = !!v;
    this.options.visible = !!v;
    for (const rec of this._tileCache.values()) {
      const ds = rec?.ds;
      if (!ds) continue;
      for (const e of ds.entities.values) {
        if (e.polyline) e.polyline.show = !!v;
      }
    }
    this.viewer?.scene?.requestRender?.();
  }

  async load() {
    if (!this._postRenderHooked) {
      this._postRenderHooked = true;
      const scene = this.viewer.scene;

      this._onPostRender = () => {
        const now = performance.now();
        const cam = this._cameraState(scene);
        const moved = !this._sameCam(cam, this._lastCam);
        this._lastCam = cam;

        if (!this._enabled) return;

        if (!moved && (now - this._lastUpdateAt) < 250) {
          this._updateStyleOnly(scene);
          return;
        }
        if (moved && (now - this._lastUpdateAt) < this.options.requestThrottleMs) {
          this._updateStyleOnly(scene);
          return;
        }

        this._lastUpdateAt = now;
        this._updateVisibleTiles(scene);
        this._updateStyleOnly(scene);
      };

      scene.postRender.addEventListener(this._onPostRender);
    }
    return this;
  }

  // ---------- タイル可視範囲算出 ----------
  _heightToZoom(h) {
    const cfg = this.options.zoomByHeight;
    const stops = (cfg && cfg.stops) ? cfg.stops.slice().sort((a,b)=>a[0]-b[0]) : [];
    if (stops.length === 0) return this.options.minZoom;
    if (h <= stops[0][0]) return Math.round(stops[0][1]);
    if (h >= stops[stops.length-1][0]) return Math.round(stops[stops.length-1][1]);
    for (let i = 0; i < stops.length - 1; i++) {
      const [h1, z1] = stops[i];
      const [h2, z2] = stops[i+1];
      if (h >= h1 && h <= h2) {
        const t = (h - h1) / (h2 - h1);
        return Math.round(z1 + (z2 - z1) * t);
      }
    }
    return this.options.minZoom;
  }
  _clampZoom(z) { return Math.max(this.options.minZoom, Math.min(this.options.maxZoom, z|0)); }

  _viewRectDeg(scene) {
    const r = Cesium.Camera.computeViewRectangle(scene);
    if (!r) return null;
    return {
      west:  Cesium.Math.toDegrees(r.west),
      south: Cesium.Math.toDegrees(r.south),
      east:  Cesium.Math.toDegrees(r.east),
      north: Cesium.Math.toDegrees(r.north)
    };
  }
  _lon2tile(lon, z){ return Math.floor(((lon + 180) / 360) * (2 ** z)); }
  _lat2tile(lat, z){
    const r = (lat * Math.PI) / 180;
    return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * (2 ** z));
  }
  _expand(a,b,buf,max){ const lo=Math.max(0,Math.min(a,b)-buf), hi=Math.min(max,Math.max(a,b)+buf); return [lo,hi]; }

  _wantedTiles(scene, z) {
    const rect = this._viewRectDeg(scene);
    if (!rect) return new Set();
    const n = 2 ** z, buf = this.options.tileBuffer|0;
    const xW = this._lon2tile(rect.west, z), xE = this._lon2tile(rect.east, z);
    const yN = this._lat2tile(rect.north, z), yS = this._lat2tile(rect.south, z);

    const wanted = new Set();
    const add = (x1,x2) => {
      const [xx1,xx2] = this._expand(x1,x2,buf,n-1);
      const [yy1,yy2] = this._expand(yN,yS,buf,n-1);
      for (let x=xx1;x<=xx2;x++) for (let y=yy1;y<=yy2;y++) wanted.add(`${z}/${x}/${y}`);
    };

    if (rect.east >= rect.west) add(xW,xE);
    else { add(0,xE); add(xW,n-1); }

    return wanted;
  }

  _tileUrl(z,x,y){
    return this.options.urlTemplate
      .replace('{z}', String(z))
      .replace('{x}', String(x))
      .replace('{y}', String(y));
  }

  async _ensureTile(key, z, x, y) {
    const hit = this._tileCache.get(key);
    if (hit) { hit.lastUsed = performance.now(); return hit.promise || hit.ds; }

    const rec = { ds: null, promise: null, lastUsed: performance.now() };
    this._tileCache.set(key, rec);

    const url = this._tileUrl(z,x,y);
    rec.promise = (async () => {
      let fc;
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw = await res.json().catch(()=>{ throw new Error('invalid json'); });
        fc = this._sanitizeLineFC(raw);
      } catch (e) {
        console.warn('[geojson-line-tiles] fetch/sanitize failed:', url, e);
        this._tileCache.delete(key);
        return null;
      }

      if (!fc.features.length) {
        rec.ds = null; rec.promise = null; return null; // 空タイル
      }

      try {
        const ds = this._buildPolylineDS(fc);
        rec.ds = ds; rec.promise = null;
        this.viewer.dataSources.add(ds);
        this._applyStyle(ds);
        this.viewer.scene.requestRender?.();
        return ds;
      } catch (e) {
        console.warn('[geojson-line-tiles] build DS failed:', url, e);
        this._tileCache.delete(key);
        return null;
      }
    })();

    return rec.promise;
  }

  // ---------- サニタイズ（Line のみ通す） ----------
  _sanitizeLineFC(input) {
    const fc = (input && input.type === 'FeatureCollection' && Array.isArray(input.features))
      ? input : { type: 'FeatureCollection', features: [] };

    const out = { type: 'FeatureCollection', features: [] };
    const isCoord = (pt) => Array.isArray(pt) && pt.length >= 2 &&
      Number.isFinite(pt[0]) && Number.isFinite(pt[1]);

    const cleanLine = (arr) => {
      if (!Array.isArray(arr)) return null;
      const pts = arr.filter(isCoord);
      return (pts.length >= 2) ? pts : null;
    };

    for (const f of fc.features) {
      if (!f || f.type !== 'Feature') continue;
      const props = (f.properties && typeof f.properties === 'object') ? f.properties : {};
      const g = f.geometry;
      if (!g || typeof g !== 'object' || !g.type) continue;

      if (g.type === 'LineString') {
        const line = cleanLine(g.coordinates);
        if (line) out.features.push({ type:'Feature', properties:props, geometry:{ type:'LineString', coordinates:line } });
      } else if (g.type === 'MultiLineString') {
        const parts = [];
        for (const part of (Array.isArray(g.coordinates) ? g.coordinates : [])) {
          const line = cleanLine(part);
          if (line) parts.push(line);
        }
        if (parts.length)
          out.features.push({ type:'Feature', properties:props, geometry:{ type:'MultiLineString', coordinates:parts } });
      }
      // 他型は破棄
    }
    return out;
  }

  // ---------- CustomDataSource に手組み ----------
  _buildPolylineDS(fc) {
    const ds = new Cesium.CustomDataSource('line-tile');
    const clamp = !!this.options.clampToGround;

    const toPositions = (coords) => {
      const flat = [];
      for (const c of coords) { flat.push(c[0], c[1]); }
      return Cesium.Cartesian3.fromDegreesArray(flat);
    };

    for (const f of fc.features) {
      const g = f.geometry;
      if (!g) continue;

      if (g.type === 'LineString') {
        const pos = toPositions(g.coordinates);
        if (pos.length < 2) continue;
        ds.entities.add({
          polyline: new Cesium.PolylineGraphics({
            positions: pos,
            width: this.options.width ?? 2,
            material: Cesium.Color.fromCssColorString(this.options.color ?? '#38bdf8'),
            clampToGround: clamp
          }),
          properties: f.properties || {}
        });
      } else if (g.type === 'MultiLineString') {
        for (const part of g.coordinates) {
          const pos = toPositions(part);
          if (pos.length < 2) continue;
          ds.entities.add({
            polyline: new Cesium.PolylineGraphics({
              positions: pos,
              width: this.options.width ?? 2,
              material: Cesium.Color.fromCssColorString(this.options.color ?? '#38bdf8'),
              clampToGround: clamp
            }),
            properties: f.properties || {}
          });
        }
      }
    }
    return ds;
  }

  _pruneTiles(maxKeep = this.options.maxTiles) {
    const keys = [...this._tileCache.keys()];
    if (keys.length <= maxKeep) return;
    const arr = keys.map(k => ({ k, t: this._tileCache.get(k)?.lastUsed || 0 })).sort((a,b)=>a.t-b.t);
    const rm = Math.max(0, arr.length - maxKeep);
    for (let i=0;i<rm;i++){
      const k = arr[i].k;
      const rec = this._tileCache.get(k);
      if (rec?.ds) this.viewer.dataSources.remove(rec.ds, true);
      this._tileCache.delete(k);
    }
  }

  async _updateVisibleTiles(scene) {
    const h = scene.camera?.positionCartographic?.height || 0;
    const z = this._clampZoom(this._heightToZoom(h));
    const wanted = this._wantedTiles(scene, z);

    // 要タイルを読み込み
    for (const key of wanted) {
      const [zz, xx, yy] = key.split('/').map(n => +n);
      this._ensureTile(key, zz, xx, yy);
    }

    // LRU 更新
    const now = performance.now();
    for (const key of wanted) {
      const rec = this._tileCache.get(key);
      if (rec) rec.lastUsed = now;
    }

    // 画面外タイルは一旦残す（LRUで間引き）
    this._pruneTiles();
    this._lastTilesWanted = wanted;
  }

  // ---------- スタイル ----------
  _applyStyle(ds) {
    const {
      color = '#38bdf8',
      width = 2,
      clampToGround = false,
      getColor = null,
      getWidth = null
    } = this.options;

    for (const e of ds.entities.values) {
      const pl = e.polyline;
      if (!pl) continue;

      const c0 = getColor ? (getColor(e.properties) ?? color) : color;
      const mat = (typeof c0 === 'string') ? Cesium.Color.fromCssColorString(c0)
        : (c0 instanceof Cesium.Color ? c0 : Cesium.Color.fromCssColorString(color));

      const w = getWidth ? (getWidth(e.properties) ?? width) : width;

      pl.material = mat;
      pl.width = w;
      pl.clampToGround = !!clampToGround;

      pl.show = this._enabled;
    }
  }

  _interpWidthByHeight(h) {
    const cfg = this.options.widthByHeight;
    if (!cfg || !Array.isArray(cfg.stops) || cfg.stops.length === 0) return null;
    const stops = cfg.stops.slice().sort((a,b)=>a[0]-b[0]);
    if (h <= stops[0][0]) return stops[0][1];
    if (h >= stops[stops.length-1][0]) return stops[stops.length-1][1];
    for (let i=0;i<stops.length-1;i++){
      const [h1,w1]=stops[i], [h2,w2]=stops[i+1];
      if (h>=h1 && h<=h2){ const t=(h-h1)/(h2-h1); return w1+(w2-w1)*t; }
    }
    return null;
  }
  _inHeightRange(h) {
    const r = this.options.visibleHeightRange;
    if (!r || r.length !== 2) return true;
    const [minH,maxH]=r;
    if (minH!=null && h<minH) return false;
    if (maxH!=null && h>maxH) return false;
    return true;
  }

  _updateStyleOnly(scene) {
    const h = scene.camera?.positionCartographic?.height || 0;
    const w = this._interpWidthByHeight(h);
    const vis = this._inHeightRange(h) && this._enabled;

    const key = `${w ?? 'base'}|${vis?1:0}`;
    if (key === this._lastStyleKey) return;
    this._lastStyleKey = key;

    for (const rec of this._tileCache.values()) {
      const ds = rec?.ds; if (!ds) continue;
      for (const e of ds.entities.values) {
        const pl = e.polyline; if (!pl) continue;
        if (w != null) pl.width = w;
        pl.show = vis;
      }
    }
  }

  // ---------- utils / destroy ----------
  _cameraState(scene) {
    const c = scene.camera;
    return { h:c.heading, p:c.pitch, r:c.roll, x:c.positionWC.x, y:c.positionWC.y, z:c.positionWC.z };
  }
  _sameCam(a,b){
    if (!a || !b) return false;
    const ang=1e-7, pos=0.02;
    return (Math.abs(a.h-b.h)<ang && Math.abs(a.p-b.p)<ang && Math.abs(a.r-b.r)<ang &&
            Math.abs(a.x-b.x)<pos && Math.abs(a.y-b.y)<pos && Math.abs(a.z-b.z)<pos);
  }

  _destroy() {
    try {
      if (this._postRenderHooked && this.viewer?.scene && this._onPostRender) {
        this.viewer.scene.postRender.removeEventListener(this._onPostRender);
      }
    } catch {}
    this._postRenderHooked = false;
    this._onPostRender = null;

    try {
      for (const rec of this._tileCache.values()) {
        if (rec?.ds) this.viewer.dataSources.remove(rec.ds, true);
      }
    } catch {}
    this._tileCache.clear();

    super._destroy?.();
  }
}