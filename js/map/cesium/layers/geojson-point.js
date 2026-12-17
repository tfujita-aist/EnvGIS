import { GeoJSONLayerBase } from './geojson-base.js';

export class PointGeoJSONLayer extends GeoJSONLayerBase {
  _styleEntities(ds) {
    const t = Cesium.JulianDate.now();
    const {
      pixelSize = 10,
      color = '#1976d2',
      outlineColor = '#ffffff',
      outlineWidth = 1.5,
      labelProp = 'name'
    } = this.options;
    for (const e of ds.entities.values) {
      e.point = new Cesium.PointGraphics({
        pixelSize,
        color: Cesium.Color.fromCssColorString(color),
        outlineColor: Cesium.Color.fromCssColorString(outlineColor),
        outlineWidth,
        disableDepthTestDistance: Number.POSITIVE_INFINITY
      });
      e.label = new Cesium.LabelGraphics({
        text: e.properties?.[labelProp]?.getValue?.(t) || '',
        font: '12px sans-serif',
        pixelOffset: new Cesium.Cartesian2(0, -18),
        fillColor: Cesium.Color.BLACK,
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 2,
        showBackground: true,
        backgroundColor: Cesium.Color.fromAlpha(Cesium.Color.WHITE, 0.6),
        scaleByDistance: new Cesium.NearFarScalar(2000, 1.0, 500000, 0.2)
      });
      e.description = undefined;
    }
  }
}