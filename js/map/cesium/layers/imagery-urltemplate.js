import { BaseLayer } from './base.js';

export class UrlTemplateImageryLayer extends BaseLayer {
  async _create() {
    const {
      urlTemplate,
      credit,
      maximumLevel = 18
    } = this.options;
    this.provider = new Cesium.UrlTemplateImageryProvider({
      url: urlTemplate,
      credit: credit,
      maximumLevel: maximumLevel
    });
    this.layer = this.viewer.imageryLayers.addImageryProvider(this.provider);
  }
  _applyVisibility(on) {
    if (this.layer) {
      this.layer.show = on;
    }
  }
  _applyOpacity(alpha) {
    if (this.layer) {
      this.layer.alpha = alpha;
    }
  }
  async _flyTo() {
  }
  _destroy() {
    if (this.layer) {
      try {
        this.viewer.imageryLayers.remove(this.layer, false);
      } catch {
      }
      this.layer = null;
      this.provider = null;
    }
  }
}