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
      height, // 明示的に高さを与える場合　（未指定なら地表）
      // 属性でスタイルを決めるフック
      // いずれも戻り値は Cesium.Color | '#rrggbb' | 'rgba(...)' | number | undefined
      getFill = null,
      getOutlineColor = null,
      getFillOpacity = null
    } = this.options || {};
    const toColor = (c, fallback = '#000') => {
      if (c instanceof Cesium.Color) {
        return c;
      }
      if (typeof c === 'string') {
        return Cesium.Color.fromCssColorString(c);
      }
      return Cesium.Color.fromCssColorString(fallback);
    };
    const resolveProps = (props) =>
      new Proxy({}, {
        get(_tgt, key) {
          const v = props?.[key];
          return (v && typeof v.getValue === 'function') ? v.getValue(t) : v;
        }
      }
    );
    const getHierarchy = (poly) => {
      if (!poly) {
        return null;
      }
      const h = poly.hierarchy ?? poly.positions;
      if (!h) {
        return null;
      }
      return (typeof h.getValue === 'function') ? h.getValue(t) : h;
    };
    const ents = [...ds.entities.values];
    const extraOutlines = [];
    for (const e of ents) {
      if (!e.polygon) {
        continue;
      }
      e.point = undefined;
      e.label = undefined;
      e.polyline = undefined;
      const propsResolved = resolveProps(e.properties);
      // フィル/アウトライン計算 （属性優先 > 既定）
      const fillColorVal = getFill ? (getFill(propsResolved) ?? fill) : fill;
      const outlineColorVal = getOutlineColor ? (getOutlineColor(propsResolved) ?? outlineColor) : outlineColor;
      const fillOpacityVal0 = getFillOpacity ? (getFillOpacity(propsResolved) ?? fillOpacity) : fillOpacity;
      const fillOpacityVal = Math.max(0, Math.min(1, Number(fillOpacityVal0)));
      // GeoJSON の階層を引き継ぎ
      const hierarchy = e.polygon?.hierarchy || e.polygon?.positions;
      // ポリゴン本体
      e.polygon = new Cesium.PolygonGraphics({
        hierarchy: hierarchy,
        material: toColor(fillColorVal, fill).withAlpha(fillOpacityVal),
        outline: !clampToGround && outline && height !== undefined, // clampToGround の場合は outline 無効 （Cesium の仕様上ワーニング回避）
        outlineColor: toColor(outlineColorVal, outlineColor),
        outlineWidth,
        height
      });
      // clamp 中にアウトラインを出す場合
      if (clampToGround && outline && outlineOnTerrain) {
        const hier = getHierarchy(e.polygon);
        if (hier) {
          const rings = [];
          if (Array.isArray(hier)) {
            rings.push(hier);
          } else if (hier.positions) {
            rings.push(hier.positions);
            if (Array.isArray(hier.holes)) {
              for (const h of hier.holes) {
                if (h?.positions?.length) {
                  rings.push(h.positions);
                }
              }
            }
          }
          for (const ring of rings) {
            if (!Array.isArray(ring) || ring.length < 2) {
              continue;
            }
            const closed = (ring[0] === ring[ring.length - 1]) ? ring : [...ring, ring[0]];
            extraOutlines.push({
              polyline: new Cesium.PolylineGraphics({
                positions: closed,
                width: outlineWidth,
                clampToGround: true,
                material: toColor(outlineColorVal, outlineColor)
              }),
              show: e.show
            });
          }
        }
      }
      // ラベル
      if (labelProp && e.properties?.[labelProp]) {
        const hier = getHierarchy(e.polygon);
        let positions = [];
        if (Array.isArray(hier)) {
          positions = hier;
        } else if (hier?.positions) {
          positions = hier.positions;
        }
        if (positions.length) {
          const centerCartesian = Cesium.BoundingSphere.fromPoints(positions).center;
          const centerCarto = Cesium.Ellipsoid.WGS84.cartesianToCartographic(centerCartesian);
          e.position = Cesium.Cartesian3.fromRadians(centerCarto.longitude, centerCarto.latitude, 0);
          const raw = e.properties[labelProp];
          const textVal = (raw && typeof raw.getValue === 'function') ? raw.getValue(t) : raw || '';
          e.label = new Cesium.LabelGraphics({
            text: String(textVal),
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
    // 追加のアウトラインを一括で注入
    for (const ent of extraOutlines) {
      ds.entities.add(ent);
    }
  }
}