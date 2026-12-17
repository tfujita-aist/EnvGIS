import { BaseLayer } from './base.js';

export class GeoJSONLayerBase extends BaseLayer {
  async _create() {
    const {
      url,
      clampToGround = false
    } = this.options;
    const is2D = this.viewer?.scene?.mode === Cesium.SceneMode.SCENE2D;
    const clampOpt = !!(this.options?.clampToGround);
    const clampForLoad = is2D ? false : clampOpt;  // 2D では強制OFF
    this.ds = await Cesium.GeoJsonDataSource.load(url, { clampToGround: clampForLoad });
    // this.ds = await Cesium.GeoJsonDataSource.load(url, { clampToGround });
    this.viewer.dataSources.add(this.ds);
    this._styleEntities?.(this.ds);
  }
  _applyVisibility(on) {
    if (this.ds) {
      this.ds.show = on;
    }
  }
  _applyOpacity(alpha) {
    if (!this.ds) {
      return;
    }
    const t = Cesium.JulianDate.now();
    for (const e of this.ds.entities.values) {
      e.point && (e.point.color = e.point.color?.getValue(t)?.withAlpha(alpha) ?? Cesium.Color.WHITE.withAlpha(alpha));
      e.label && (e.label.fillColor = e.label.fillColor?.getValue(t)?.withAlpha(alpha) ?? Cesium.Color.BLACK.withAlpha(alpha));
      e.polyline && (e.polyline.material = (e.polyline.material?.color?.getValue?.(t)?.withAlpha?.(alpha))
                                         ? new Cesium.ColorMaterialProperty(e.polyline.material.color.getValue(t).withAlpha(alpha))
                                         : Cesium.Color.WHITE.withAlpha(alpha));
      e.polygon && (e.polygon.material = (e.polygon.material?.color?.getValue?.(t)?.withAlpha?.(alpha))
                                       ? e.polygon.material.color.getValue(t).withAlpha(alpha)
                                       : Cesium.Color.WHITE.withAlpha(alpha));
    }
  }
  async _flyTo(opts) {
    return this.viewer.flyTo(this.ds, opts);
  }
  _destroy() {
    if (this.ds) {
      try {
        this.viewer.dataSources.remove(this.ds, true);
      } catch {
      }
      this.ds = null;
    }
  }
}