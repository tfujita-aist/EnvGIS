import { BaseLayer } from './base.js';

const padTwo = n => String(n).padStart(2, '0');
const padFour = n => String(n).padStart(4, '0');
const parts2Stamp = (p) => `${p.yyyy}${p.mm}${p.dd}${p.hh}${p.minsec}`;

function date2DateTimeParts(d, useUTC = true) {
  const yr = useUTC ? d.getUTCFullYear() : d.getFullYear();
  const mo = (useUTC ? d.getUTCMonth() : d.getMonth()) + 1;
  const da = useUTC ? d.getUTCDate() : d.getDate();
  const hr = useUTC ? d.getUTCHours() : d.getHours();
  const mi = useUTC ? d.getUTCMinutes() : d.getMinutes();
  const sc = useUTC ? d.getUTCSeconds() : d.getSeconds();
  return {
    yyyy: padFour(yr),
    mm: padTwo(mo),
    dd: padTwo(da),
    hh: padTwo(hr),
    minsec: `${padTwo(mi)}${padTwo(sc)}`
  };
}

function fillLocalTemplate(tpl, parts) {
  return tpl
    .replace('{yyyy}', parts.yyyy)
    .replace('{mm}', parts.mm)
    .replace('{dd}', parts.dd)
    .replace('{hh}', parts.hh)
    .replace('{minsec}', parts.minsec);
}

function normalizeDateTime(dt, { useUTC = true } = {}) {
  if (dt instanceof Date) {
    return date2DateTimeParts(dt, useUTC);
  }
  if (typeof dt === 'string') {
    // 'YYYY-MM-DDTHH:mm:ss', 'YYYY-MM-DDTHH:mm:ss+tt:zz' フォーマットなど
    const d = new Date(dt);
    if (isNaN(d)) {
      throw new Error(`Invalid dateTime string: ${dt}`);
    }
    return date2DateTimeParts(d, useUTC);
  }
  if (dt && typeof dt === 'object' && 'yyyy' in dt && 'mm' in dt && 'dd' in dt && 'hh' in dt && 'minsec' in dt) {
    return {
      yyyy: padFour(dt.yyyy),
      mm: padTwo(dt.mm),
      dd: padTwo(dt.dd),
      hh: padTwo(dt.hh),
      minsec: padFour(dt.minsec),
    };
  }
  throw new Error('dateTime is required (Date | ISO string | { yyyy, mm, dd, hh, minsec }).');
}

export class JmaNowcImageryLayer extends BaseLayer {
  _fixedUrlTemplate = null;
  _activeLevel = null;
  _moveEndHandler = null;
  _timeCatalog = {
    local: new Set(),
    live: new Set()
  };
  _swapSeq = 0; // フェード切替の世代管理
  _currentKey = null; // 現在適用中の (url|z) キー
  _currentLayer = null; // 現行レイヤ
  _currentOpacity = 1.0;  // 現行レイヤの目標不透明度　（options.opacity）
  _pendingLayer = null; // フェード待ちレイヤ
  _estimateViewLevel() {
    // 画面上で地表を実測して m/px から z を求める
    const zRaw = this._estimateZBySampling();
    const minL = this.options.minLevel ?? 0;
    const maxL = this.options.maxLevel ?? 18;
    const clamped = Math.max(minL, Math.min(maxL, zRaw));
    return this._snapLevel(clamped);
  }
  _estimateZBySampling() {
    // 画面中央付近の 2 点をレイで地表交差 （globe.pick 優先、失敗時は pickEllipsoid）
    const scene = this.viewer.scene;
    const canvas = this.viewer.canvas;
    const w = canvas.clientWidth || canvas.width || 1024;
    const h = canvas.clientHeight || canvas.height || 768;
    const ellipsoid = (scene.globe && scene.globe.ellipsoid) || Cesium.Ellipsoid.WGS84;
    // 横 64px で測る (失敗したら、縦 64px でリトライ)
    const samples = [
      {
        p1: new Cesium.Cartesian2(Math.max(0, Math.floor(w / 2 - 32)), Math.floor(h / 2)),
        p2: new Cesium.Cartesian2(Math.min(w - 1, Math.floor(w / 2 + 32)), Math.floor(h / 2))
      },
      {
        p1: new Cesium.Cartesian2(Math.floor(w / 2), Math.max(0, Math.floor(h / 2 - 32))),
        p2: new Cesium.Cartesian2(Math.floor(w / 2), Math.min(h - 1, Math.floor(h / 2 + 32)))
      }
    ];
    let cart1 = null, cart2 = null;
    for (const s of samples) {
      cart1 = this._pickCartographic(s.p1, scene, ellipsoid);
      cart2 = this._pickCartographic(s.p2, scene, ellipsoid);
      if (cart1 && cart2) break;
    }
    if (!cart1 || !cart2) {
      // 失敗した場合は、現行 or 既定 (最低) のズームレベルを返す
      return this._activeLevel ?? (this.options.supportedLevels?.[0] ?? 4);
    }
    // 中央緯度での地上距離から m/px を算出
    const phi = (cart1.latitude + cart2.latitude) * 0.5;
    const geod = new Cesium.EllipsoidGeodesic(cart1, cart2, ellipsoid);
    const dist = Math.max(1e-3, geod.surfaceDistance);  // [m]
    const px = Math.max(1, Math.hypot(samples[0].p2.x - samples[0].p1.x, samples[0].p2.y - samples[0].p1.y)); // 64 近辺
    const metersPerPx = dist / px;
    // WebMercator: mpp = (2πR cosφ) / (tileSize · 2^z) → z を解く
    const R = ellipsoid.maximumRadius;
    const tileSize = this.options.tileSize || 256;
    const zRaw = Math.log2((2 * Math.PI * R * Math.cos(phi)) / (tileSize * metersPerPx));
    return zRaw;
  }
  _pickCartographic(winPos, scene, ellipsoid) {
    // globe.pick で地表　（平面/地形）　に当てる (失敗時は pickEllipsoid でトライ)
    try {
      const ray = scene.camera.getPickRay(winPos);
      if (ray) {
        const p = scene.globe?.pick(ray, scene);
        if (p) {
          return Cesium.Cartographic.fromCartesian(p, ellipsoid);
        }
      }
    } catch {
    }
    try {
      const p = scene.camera.pickEllipsoid(winPos, ellipsoid);
      if (p) {
        return Cesium.Cartographic.fromCartesian(p, ellipsoid);
      }
    } catch {
    }
    return null;
  }
  _snapLevel(z) {
    // JMA NowCast の実際の配信状況に合わせてズームレベル 4, 6, 8, 10 にスナップ
    const levels = (this.options.supportedLevels && this.options.supportedLevels.length)
                 ? [...this.options.supportedLevels]
                 : [4, 6, 8, 10];
    levels.sort((a, b) => a - b);
    const policy = (this.options.snapPolicy || 'floor').toLowerCase(); // 'floor' or 'nearest'
    if (policy === 'nearest') {
      let best = levels[0], bestDiff = Math.abs(z - best);
      for (const lv of levels) {
        const d = Math.abs(z - lv);
        if (d < bestDiff) {
          best = lv;
          bestDiff = d;
        }
      }
      return best;
    }
    let chosen = levels[0];
    for (const lv of levels) {
      if (z >= lv) {
        chosen = lv;
      } else {
        break;
      }
    }
    return chosen;
  }
  _currentUrlTemplate(isoOpt) {
    if (this._fixedUrlTemplate) {
      return this._fixedUrlTemplate;
    }
    const dt = (isoOpt ?? this.options.dateTime);
    if (!dt) {
      return null;
    }
    const partsUTC = normalizeDateTime(dt, { useUTC: true });
    const stamp = parts2Stamp(partsUTC);
    const mode = (this.options.mode || 'all').toLowerCase();
    const localUrl = this.options.localPathTemplate
                   ? fillLocalTemplate(this.options.localPathTemplate, partsUTC)
                   : null;
    const liveUrl = this.options.liveUrlTemplate
                   ? this.options.liveUrlTemplate.replace(/{YYYYMMDDhhmmss}/g, stamp)
                   : null;
    if (mode === 'local') {
      return localUrl;
    }
    if (mode === 'live') {
      return liveUrl;
    }
    // 'all' の場合は時刻毎に出し分け
    const isoZ = (typeof isoOpt === 'string') ? isoOpt : null;
    if (isoZ) {
      const inLive  = this._timeCatalog.live.has(isoZ);
      const inLocal = this._timeCatalog.local.has(isoZ);
      if (inLive && liveUrl) {
        return liveUrl;
      }
      if (inLocal && localUrl) {
        return localUrl;
      }
    }
    // どちらにも無い （未知時刻） の場合はローカル優先 （無ければライブ）
    return localUrl || liveUrl;
  }
  _setUrlTemplate(url) {
    // url が null/空なら固定を解除
    this._fixedUrlTemplate = (url && String(url).trim()) ? String(url) : null;
    // 可視なら即反映 （不可視なら次回 ON 時に反映）
    if (this.viewer && this._visible) {
      const lvl = this._activeLevel ?? this._estimateViewLevel();
      const u = this._currentUrlTemplate(this.options.dateTime);
      this._applyProvider(u, lvl);
    }
  }
  _makeProvider(url, fixedLevel) {
    return new Cesium.UrlTemplateImageryProvider({
      url: url,
      credit: this.options.credit || 'JMA NowCast',
      minimumLevel: fixedLevel,
      maximumLevel: fixedLevel,
      rectangle: this.options.rectangle || Cesium.Rectangle.fromDegrees(120.5, 21.0, 149.0, 47.0),
      tilingScheme: this.options.tilingScheme || new Cesium.WebMercatorTilingScheme(),
      tileWidth: this.options.tileSize || 256,
      tileHeight: this.options.tileSize || 256,
      hasAlphaChannel: true
    });
  }
  async _applyProvider(url, level) {
    if (!url) {
      this._removeAllLayers();
      this._currentKey = null;
      this._activeLevel = level ?? this._activeLevel;
      return;
    }
    const key = `${url}|z${level}`;
    if (this._currentKey === key && this._currentLayer) {
      return;
    }
    this._currentKey = key;
    const L = this.viewer.imageryLayers;
    const old = this._currentLayer;
    const oldTargetAlpha = this._opacity ?? 1.0;
    // 既存 pending があれば中止＆除去 （重なり増殖を防ぐ）
    if (this._pendingLayer) {
      try {
        L.remove(this._pendingLayer, false);
      } catch {
      }
      this._pendingLayer = null;
      // 途中で old.alpha が変更されているかもしれないので目標値に戻す
      if (old) {
        old.alpha = oldTargetAlpha;
      }
    }
    // 新プロバイダとレイヤ （上に追加、alpha は 0）
    const provider = this._makeProvider(url, level);
    const next = L.addImageryProvider(provider);
    L.raiseToTop(next);
    next.alpha = 0.0;
    next.show = true;
    this._pendingLayer = next;
    // 最初のタイルを待つ （最大待機時間を過ぎたらそのままフェード）
    const mySeq = ++this._swapSeq;
    await this._awaitFirstTile(provider, this.options.firstTileTimeoutMs ?? 800);
    if (mySeq !== this._swapSeq) {
      // もっと新しい切替が来た場合は今の pending を撤去
      try {
        L.remove(next, false);
      } catch {
      }
      if (old) {
        old.alpha = oldTargetAlpha;
      }
      this._pendingLayer = null;
      return;
    }
    // 旧から新にフェード （新しい切替が来たら即中断して片付け)
    const fadeMs = this.options.fadeMs ?? 300;
    const start = performance.now();
    const scene = this.viewer.scene;
    await new Promise((resolve) => {
      const step = () => {
        if (mySeq !== this._swapSeq) {
          // 中断して pending を撤去し、old を元に
          try {
            L.remove(next, false);
          } catch {
          }
          if (old) {
            old.alpha = oldTargetAlpha;
          }
          this._pendingLayer = null;
          return resolve();
        }
        const t = Math.min(1, (performance.now() - start) / fadeMs);
        next.alpha = oldTargetAlpha * t;
        if (old) {
          old.alpha = oldTargetAlpha * (1 - t);
        }
        scene.requestRender();
        if (t < 1) {
          requestAnimationFrame(step);
        } else {
          resolve();
        }
      };
      requestAnimationFrame(step);
    });
    if (mySeq !== this._swapSeq) { // 更新直前に中断された場合
      try {
        L.remove(next, false);
      } catch {
      }
      if (old) {
        old.alpha = oldTargetAlpha;
      }
      this._pendingLayer = null;
      return;
    }
    // 旧を破棄して新に更新
    if (old) {
      try {
        L.remove(old, false);
      } catch {
      }
    }
    this.provider = provider;
    this.layer = next;
    this._currentLayer = next;
    this._pendingLayer = null;
    this._activeLevel = level;
    this.setVisible(this._visible);
    this.setOpacity(this._opacity);
  }
  _awaitFirstTile(provider, timeoutMs = 800) {
    // requestImage を一時フックして、最初に画像が返ったら resolve
    return new Promise((resolve) => {
      const orig = provider.requestImage?.bind(provider);
      if (!orig) {
        return resolve(); // 念のため
      }
      let done = false;
      const fini = () => {
        if (done) {
          return;
        }
        done = true;
        // 元に戻す
        try {
          provider.requestImage = orig;
        } catch {
        }
        resolve();
      };
      const timer = setTimeout(fini, timeoutMs);
      provider.requestImage = (x, y, z, req) => {
        const r = orig(x, y, z, req);
        Promise.resolve(r).then((img) => {
          if (img && !done) {
            clearTimeout(timer);
            fini();
          }
        }).catch(() => { /* 無視 */ });
        return r;
      };
    });
  }
  _removeAllLayers() {
    const L = this.viewer?.imageryLayers;
    if (!L) {
      return;
    }
    if (this._pendingLayer) {
      try {
        L.remove(this._pendingLayer, false);
      } catch {
      }
      this._pendingLayer = null;
    }
    if (this._currentLayer) {
      try {
        L.remove(this._currentLayer, false);
      } catch {
      }
      this._currentLayer = null;
    }
    this.layer = null;
    this.provider = null;
  }
  async _create() {
    const level = this._estimateViewLevel();
    this._activeLevel = level;
    if (this._visible) {
      const url = this._currentUrlTemplate(this.options.dateTime);
      if (url) {
        this._applyProvider(url, level);
      }
    }
    // カメラ移動終了ごとに、必要ならレベルだけ入れ替え（プロバイダ再生成）
    this._moveEndHandler = () => {
      if (!this._visible) { // 可視のときだけ
        return;
      }
      const snapped = this._estimateViewLevel();
      if (snapped !== this._activeLevel) {
        this._applyProvider(this._currentUrlTemplate(this.options.dateTime), snapped);
        this.viewer.scene.requestRender();
      }
    };
    this.viewer.camera.moveEnd.addEventListener(this._moveEndHandler);
  }
  _applyVisibility(on) {
    // OFF のときは残骸を掃除 （重なり防止）
    if (!on) {
      this._removeAllLayers();
      return;
    }
    const url = this._currentUrlTemplate(this.options.dateTime);
    const lvl = this._activeLevel ?? this._estimateViewLevel();
    if (url) {
      this._applyProvider(url, lvl);
    }
  }
  _applyOpacity(alpha) {
    this._currentOpacity = alpha ?? 1.0;
    if (this._currentLayer) {
      this._currentLayer.alpha = this._currentOpacity;
    }
    if (this._pendingLayer) {
      this._pendingLayer.alpha = Math.min(this._pendingLayer.alpha, this._currentOpacity);
    }
  }
  async _flyTo() {
  }
  _destroy() {
    if (this._moveEndHandler) {
      try {
        this.viewer.camera.moveEnd.removeEventListener(this._moveEndHandler);
      } catch {
      }
      this._moveEndHandler = null;
    }
    this._swapSeq++;
    this._removeAllLayers();
  }
  async setTime(newTime) {
    if (newTime == null || newTime === '') {
      return;
    }
    this.options.dateTime = newTime;
    if (!this.viewer || !this._visible) {
      return;
    }
    const url = this._currentUrlTemplate(newTime);
    const lvl = this._activeLevel ?? this._estimateViewLevel();
    this._applyProvider(url, lvl);
  }
  async setMode(mode) {
    this.options.mode = mode;
    // monthly 以外に切り替えたら固定URLを解除 （live/local/all のルートへ）
    if (String(mode).toLowerCase() !== 'monthly') {
      this._setUrlTemplate(null);
    }
    if (!this.viewer || !this._visible) {
      return;
    }
    const lvl = this._activeLevel ?? this._estimateViewLevel();
    const url = this._currentUrlTemplate(this.options.dateTime);
    this._applyProvider(url, lvl);
  }
  async setTimeCatalog({ local = [], live = [] } = {}) {
    const toSet = (arr) => new Set((Array.isArray(arr) ? arr : []).filter(Boolean));
    this._timeCatalog.local = toSet(local);
    this._timeCatalog.live  = toSet(live);
    // カタログ更新に合わせて、現在時刻のURLを再評価
    if (this.viewer && this._visible && this.options.dateTime) {
      const url = this._currentUrlTemplate(this.options.dateTime);
      const lvl = this._activeLevel ?? this._estimateViewLevel();
      this._applyProvider(url, lvl);
    }
  }
  async setMonth(yearMonth) {
    const [yyyy, mm] = yearMonth.split('-');
    const url = this.options.monthlyPathTemplate.replace('{yyyy}', yyyy).replace('{mm}', mm);
    this._setUrlTemplate(url);
  }
}