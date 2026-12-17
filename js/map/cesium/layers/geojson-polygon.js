import { GeoJSONLayerBase } from './geojson-base.js';

export class PolygonGeoJSONLayer extends GeoJSONLayerBase {
  _styleEntities(ds) {
    const t = Cesium.JulianDate.now();
    const {
      fill = '#1155cc',
      fillOpacity = 0.15,
      outline = true,
      outlineColor = '#003366',
      outlineWidth = 1.0,
      clampToGround = false,
      outlineOnTerrain = true,
      labelProp,
      labelFont = '12px sans-serif',
      height
    } = this.options;
    for (const e of ds.entities.values) {
      e.point = undefined;
      e.label = undefined;
      e.polyline = undefined;
      e.polygon = new Cesium.PolygonGraphics({
        hierarchy: e.polygon?.hierarchy || e.polygon?.positions,
        material: Cesium.Color.fromCssColorString(fill).withAlpha(fillOpacity),
        outline: !clampToGround && outline && height !== undefined, // 地形に貼り付ける場合は outline を無効 （ワーニング回避）
        outlineColor: Cesium.Color.fromCssColorString(outlineColor),
        outlineWidth,
        height
      });
      // clamp 中にアウトラインを出す場合
      if (clampToGround && outline && outlineOnTerrain) {
        const hier = e.polygon.hierarchy.getValue(t);
        const rings = [hier.positions, ...(hier.holes || []).map(h => h.positions)];
        rings.forEach((ring) => {
          if (!ring || ring.length < 2) {
            return;
          }
          const closed = ring[0] === ring[ring.length - 1]
                       ? ring
                       : [...ring, ring[0]];
          // 同じ Entity に polyline をぶら下げる （複数リングは簡易に1本ずつ）
          (e.polyline ??= new Cesium.PolylineGraphics()).positions = closed;
          e.polyline.width = outlineWidth;
          e.polyline.clampToGround = true;
          e.polyline.material = Cesium.Color.fromCssColorString(outlineColor);
        });
      }
      // ラベル
      if (labelProp && e.properties?.[labelProp]) {
        // ポリゴンの代表点（BoundingSphere の中心を使用）
        const hier = e.polygon.hierarchy.getValue(t);
        const positions = hier?.positions || [];
        if (positions.length) {
          const centerCartesian = Cesium.BoundingSphere.fromPoints(positions).center;
          const centerCarto = Cesium.Ellipsoid.WGS84.cartesianToCartographic(centerCartesian);
          e.position = Cesium.Cartesian3.fromRadians(centerCarto.longitude, centerCarto.latitude, 0);
          e.label = new Cesium.LabelGraphics({
            text: e.properties[labelProp].getValue(t) || '',
            font: labelFont,
            fillColor: Cesium.Color.BLACK,
            outlineColor: Cesium.Color.WHITE,
            outlineWidth: 2,
            showBackground: true,
            backgroundColor: Cesium.Color.fromAlpha(Cesium.Color.WHITE, 0.6),
            // heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,  // 地形がある場合に地面へ貼り付け
            scaleByDistance: new Cesium.NearFarScalar(2000, 1.0, 500000, 0.2)
          });
        }
      }
    }
  }
}