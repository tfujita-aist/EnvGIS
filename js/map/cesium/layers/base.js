export class BaseLayer {
  constructor(id, options = {}) {
    this.id = id;
    this.options = options;
    this._visible = options.visible ?? true;
    this._opacity = options.opacity ?? 1.0;
    this.viewer = null;
  }
  async addTo(viewer) {
    this.viewer = viewer;
    await this._create();
    this.setVisible(this._visible);
    this.setOpacity(this._opacity);
  }
  async _create() {
  }
  setVisible(on) {
    this._visible = on;
    this._applyVisibility?.(on);
  }
  setOpacity(alpha) {
    this._opacity = alpha;
    this._applyOpacity?.(alpha);
  }
  async flyTo(opts = {}) {
    if (this._flyTo) {
      return this._flyTo(opts);
    }
  }
  remove() {
    this._destroy?.();
    this.viewer = null;
  }
}