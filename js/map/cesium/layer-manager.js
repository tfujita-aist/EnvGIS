import { PointGeoJSONLayer }   from './layers/geojson-point.js';
import { LineGeoJSONLayer }    from './layers/geojson-line.js';
import { LineGeoJSONTileLayer }    from './layers/geojson-line-tiles.js';
import { PolygonGeoJSONLayer } from './layers/geojson-polygon.js';
import { UrlTemplateImageryLayer } from './layers/imagery-urltemplate.js';
import { JmaNowcImageryLayer } from './layers/imagery-jmanowc.js';

const registry = {
  'geojson-point': PointGeoJSONLayer,
  'geojson-line': LineGeoJSONLayer,
  'geojson-line-tiles': LineGeoJSONTileLayer,
  'geojson-polygon': PolygonGeoJSONLayer,
  'imagery-urltemplate': UrlTemplateImageryLayer,
  'imagery-jmanowc': JmaNowcImageryLayer,
  // 'imagery-wms': WmsImageryLayer, ... 必要に応じて追加
};

export class LayerManager {
  constructor(viewer) {
    this.viewer = viewer;
    this.layers = new Map();
    this.order = [];
    // this.homeTargetId = null;
  }
  register(def) {
    const Cls = registry[def.type];
    if (!Cls) {
      throw new Error(`Unknown layer type: ${def.type}`);
    }
    this.layers.set(def.id, new Cls(def.id, def.options));
    this.order.push(def.id);
    // if (def.isHome) {
    //   this.homeTargetId = def.id;
    // }
  }
  registerMany(defs = []) {
    defs.forEach(d => this.register(d));
  }
  async init() {
    for (const id of this.order) {
      const layer = this.layers.get(id);
      if (layer) {
        await layer.addTo(this.viewer);
      }
    }
  }
  async add(id) {
    const l = this.layers.get(id);
    if (!l) {
      throw new Error(`layer not found: ${id}`);
    }
    if (!l.viewer) {
      await l.addTo(this.viewer);
    }
  }
  remove(id) {
    const l = this.layers.get(id);
    if (!l) {
      return;
    }
    l.remove();
  }
  setVisible(id, on) {
    this.layers.get(id)?.setVisible(on);
  }
  setOpacity(id, a) {
    this.layers.get(id)?.setOpacity(a);
  }
  async flyTo(id, opts) {
    return this.layers.get(id)?._flyTo?.(opts);
  }
  async flyToHome() {
    // if (this.homeTargetId && this.layers.get(this.homeTargetId)) {
    //   return this.flyTo(this.homeTargetId);
    // }
    // // カメラを日本周辺へ
    // this.viewer.camera.flyTo({
    //   destination: Cesium.Cartesian3.fromDegrees(135.0, 35.0, 6000000)
    // });
    // カメラを那須周辺へ
    this.viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(140.0, 36.98, 62400)
    });
  }
}