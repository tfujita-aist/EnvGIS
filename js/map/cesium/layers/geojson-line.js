import { GeoJSONLayerBase } from './geojson-base.js';

export class LineGeoJSONLayer extends GeoJSONLayerBase {
  constructor(...args) {
    super(...args);
    this._postRenderHooked = false;
    this._postRender = null;
    this._optBaseWidth = null;
  }
  _styleEntities(ds) {
    const {
      color = '#38bdf8',
      width = 2,
      clampToGround = false,
      getColor = null,
      getWidth  = null,
      widthByHeight = null,       // { stops: [[h,w],...]}
      widthScaleByHeight = null,   // { stops: [[h, scale], ...] }
      visibleHeightRange = null,  // [minH, maxH] 使うときだけ可視制御
      minWidthPx = 1.8,
      debug = false
    } = this.options || {};
    this._optBaseWidth = width;
    const scene = this.viewer?.scene;
    const clampEff = scene?.mode === Cesium.SceneMode.SCENE2D ? false : !!clampToGround;
    let styled = 0, noPolyline = 0, noPositions = 0;
    let west = +Infinity, south = +Infinity, east = -Infinity, north = -Infinity;
    const now = Cesium.JulianDate.now();
    for (const e of ds.entities.values) {
      e.point = undefined;
      e.label = undefined;
      const positions = e.polyline?.positions;
      if (!positions) {
        noPolyline++;
        continue;
      }
      try {
        const pos = positions.getValue?.(now) || positions;
        if (pos && pos.length) {
          for (let i = 0; i < pos.length; i++) {
            const c = Cesium.Cartographic.fromCartesian(pos[i]);
            if (!c) {
              continue;
            }
            const lon = Cesium.Math.toDegrees(c.longitude);
            const lat = Cesium.Math.toDegrees(c.latitude);
            west = Math.min(west, lon);
            east = Math.max(east, lon);
            south = Math.min(south, lat);
            north = Math.max(north, lat);
          }
        } else {
          noPositions++;
        }
      } catch {
      }
      const baseColor = getColor ? (getColor(e.properties) ?? color) : color;
      const matColor = (typeof baseColor === 'string')
        ? Cesium.Color.fromCssColorString(baseColor)
        : (baseColor instanceof Cesium.Color ? baseColor : Cesium.Color.fromCssColorString(color));
      const baseWidth = getWidth ? (getWidth(e.properties) ?? width) : width;
      e.__baseWidth = Number.isFinite(baseWidth) ? Number(baseWidth) : width;
      // 新しい Polyline を割り当て （arcType: NONE で余計な球面補間を抑制）
      e.polyline = new Cesium.PolylineGraphics({
        positions: positions,
        material: matColor,
        width: e.__baseWidth,
        clampToGround: clampEff,
        arcType: Cesium.ArcType.NONE,
        show: true
      });
      styled++;
    }
    if (debug) {
      console.info(
        '[LineGeoJSONLayer]',
        `entities=${ds.entities.values.length}`,
        `styled=${styled}`,
        `noPolyline=${noPolyline}`,
        `noPositions=${noPositions}`,
        `clampEff=${clampEff}`,
        Number.isFinite(west)
          ? `extent={west:${west.toFixed(6)}, south:${south.toFixed(6)}, east:${east.toFixed(6)}, north:${north.toFixed(6)}}`
          : 'extent=NA'
      );
    }
    // ---------- 動的太さ / 高さレンジ可視制御 （postRender） ----------
    const wantDynamic = (widthByHeight && Array.isArray(widthByHeight.stops) && widthByHeight.stops.length)
                      || (widthScaleByHeight && Array.isArray(widthScaleByHeight.stops) && widthScaleByHeight.stops.length)
                      || visibleHeightRange;
    if (!this._postRenderHooked && wantDynamic) {
      this._postRenderHooked = true;
      const interpStops = (stops, h) => {
        const arr = stops.slice().sort((a, b) => a[0] - b[0]);
        if (h <= arr[0][0]) {
          return arr[0][1];
        }
        if (h >= arr[arr.length - 1][0]) {
          return arr[arr.length-1][1];
        }
        for (let i = 0; i < arr.length - 1; i++) {
          const [h1, v1] = arr[i], [h2, v2] = arr[i + 1];
          if (h >= h1 && h <= h2) {
            const t = (h - h1) / (h2 - h1);
            return v1 + (v2 - v1) * t;
          }
        }
        return arr[arr.length - 1][1];
      };
      const hasRange = Array.isArray(visibleHeightRange) && visibleHeightRange.length === 2;
      const inHeightRange = (h) => {
        if (!hasRange) {
          return true;
        }
        const [minH, maxH] = visibleHeightRange;
        if (minH != null && h < minH) {
          return false;
        }
        if (maxH != null && h > maxH) {
          return false;
        }
        return true;
      };
      let lastRun = 0;
      const EPS = 0.05;
      this._postRender = () => {
        if (!this._visible || !ds.show || !scene) {
          return;
        }
        const nowT = performance.now();
        if (nowT - lastRun < 120) {
          return; // 約8fps
        }
        lastRun = nowT;
        const cam = scene.camera?.positionCartographic;
        const h = cam ? cam.height : 0;
        const absW = (widthByHeight && widthByHeight.stops) ? interpStops(widthByHeight.stops, h) : null;
        const mulS = (widthScaleByHeight && widthScaleByHeight.stops) ? interpStops(widthScaleByHeight.stops, h) : null;
        const show = inHeightRange(h);
        for (const e of ds.entities.values) {
          const pl = e.polyline;
          if (!pl) {
            continue;
          }
          const baseW = Number.isFinite(e.__baseWidth) ? e.__baseWidth : (Number.isFinite(this._optBaseWidth) ? this._optBaseWidth : 1);
          let targetW = null;
          if (mulS != null) { // 倍率でスケール（相対太さをそのまま保つ）
            targetW = baseW * mulS;
          }
          if (absW != null) { // 絶対値指定もある場合、レイヤ既定幅に対する相対比をかけて“相対太さ”を維持 (= 既定幅 width の線が absW になり、他はそれに比例)
            const optBase = Number.isFinite(this._optBaseWidth) ? this._optBaseWidth : 1;
            const rel = baseW / optBase;
            const candidate = absW * rel;
            targetW = (targetW == null) ? candidate : targetW;
          }
          if (targetW != null) {
            targetW = Math.max(minWidthPx, targetW);
            const curr = (typeof pl.width?.getValue === 'function') ? pl.width.getValue(Cesium.JulianDate.now()) : pl.width;
            if (!Number.isFinite(curr) || Math.abs(curr - targetW) > EPS) {
              pl.width = targetW;
            }
          }
          if (hasRange && pl.show !== show) {
            pl.show = show;
          }
        }
      };
      scene.postRender.addEventListener(this._postRender);
    }
  }
  _destroy() {
    // postRender の解除
    try {
      if (this._postRenderHooked && this.viewer?.scene && this._postRender) {
        this.viewer.scene.postRender.removeEventListener(this._postRender);
      }
    } catch {
    }
    this._postRenderHooked = false;
    this._postRender = null;
    super._destroy?.();
  }
}