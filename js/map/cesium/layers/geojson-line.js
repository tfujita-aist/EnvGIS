import { GeoJSONLayerBase } from './geojson-base.js';

export class LineGeoJSONLayer extends GeoJSONLayerBase {
  _styleEntities(ds) {
    const {
      color = '#38bdf8',
      width = 2,
      clampToGround = false
    } = this.options;
    for (const e of ds.entities.values) {
      e.point = undefined;
      e.label = undefined;
      e.polyline = new Cesium.PolylineGraphics({
        positions: e.polyline?.positions,
        material: Cesium.Color.fromCssColorString(color),
        width,
        clampToGround
      });
    }
  }
}