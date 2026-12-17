import { GeoJSONLayerBase } from './geojson-base.js';

export class PointGeoJSONLayer extends GeoJSONLayerBase {
  constructor(...args) {
    super(...args);
    this._selectionHooked = false;
    this._lastSelected = null;
    this._measureCtx = null;
    this._labels = [];
    this._layoutHooked = false;
    this._layoutStepRef = null;
    this._camLast = null;
    this._camMovedAt = 0;
    this._camIdleMs = 250; // msec
    this._siPatched = false;
  }
  _escapeHtml(str = '') {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  _buildInfoHtml(props) {
    const v = (k) => props?.[k]?.getValue?.() ?? props?.[k] ?? '';
    const esc = this._escapeHtml.bind(this);
    // 改行 (\r?\n)を <br> に変換
    const descText = v('description');
    const descHtml = descText ? esc(String(descText)).replace(/\r?\n/g, '<br>') : '';
    return `
      <div style="font:16px/1.5 system-ui,sans-serif; padding:4px 2px;">
        ${v('municipality') ? `<div><b>市町村:</b> ${esc(v('municipality'))}</div>` : ''}
        ${v('address')      ? `<div style="margin-top:6px;"><b>所在地:</b> ${esc(v('address'))}</div>` : ''}
        ${v('description')  ? `<div style="margin-top:6px;"><b>概要等:</b> ${descHtml}</div>` : ''}
        ${v('sources')      ? `<div style="margin-top:6px;"><a href="${esc(v('sources'))}" target="_blank" rel="noopener">情報元</a></div>` : ''}
      </div>`;
  }
  _measure(text, font) {
    // テキストのピクセルサイズを測る
    if (!this._measureCtx) {
      this._measureCtx = document.createElement('canvas').getContext('2d');
    }
    this._measureCtx.font = font || '16px system-ui,sans-serif';
    const w = Math.ceil(this._measureCtx.measureText(String(text || '')).width);
    const px = /\b(\d+)px\b/.exec(this._measureCtx.font)?.[1];
    const h = (px ? parseInt(px, 10) : 16); // 上下
    return [w, h];
  }
  _computeLabelRadius(pixelSize) {
    // シンボル円を避けるためのベース距離
    return Math.max(12, Math.round(pixelSize * 0.5 + 10));
  }
  _nearestPointOnRect(ax, ay, rect) {
    // anchor から rect への最近点 （線の終点用）
    return [
      Math.max(rect.left, Math.min(ax, rect.right)),
      Math.max(rect.bottom, Math.min(ay, rect.top))
    ]
  }
  _hAnchorFrom(dx) {
    // // 位置に応じた text-anchor
    // if (dx > 6) {
    //   return Cesium.HorizontalOrigin.LEFT;  // ラベルがシンボルの右側に位置する場合、左揃え
    // }
    // if (dx < -6) {
    //   return Cesium.HorizontalOrigin.RIGHT; // ラベルがシンボルの左側に位置する場合、右揃え
    // }
    // return Cesium.HorizontalOrigin.CENTER;  // ラベルがシンボルの上下に位置する場合、中央揃え
    return Cesium.HorizontalOrigin.CENTER;
  }
  _screenToWorld(scene, x, y) {
    // 画面座標 （下原点） → ワールド座標 （地表/楕円体）
    const win = new Cesium.Cartesian2(x, y);
    // 地形がある場合は globe.pick （なければ pickEllipsoid）
    if (scene.globe) {
      const ray = scene.camera.getPickRay(win);
      const p = scene.globe.pick(ray, scene);
      if (p) {
        return p;
      }
    }
    return scene.camera.pickEllipsoid(win, (scene.globe && scene.globe.ellipsoid) || Cesium.Ellipsoid.WGS84) || null;
  }
  _cameraState(scene) {
    const c = scene.camera;
    return {
      h: c.heading,
      p: c.pitch,
      r: c.roll,
      x: c.positionWC.x,
      y: c.positionWC.y,
      z: c.positionWC.z
    };
  }
  _sameCam(a, b) {
    if (!a || !b) {
      return false;
    }
    // 微小変化は無視 （閾値は暫定）
    const angEps = 1e-6, posEps = 0.01;
    return (Math.abs(a.h - b.h) < angEps && Math.abs(a.p - b.p) < angEps && Math.abs(a.r - b.r) < angEps &&
            Math.abs(a.x - b.x) < posEps && Math.abs(a.y - b.y) < posEps && Math.abs(a.z - b.z) < posEps);
  }
  _ensureSelectOverlay() {
    if (!this.viewer || this._selectOverlayDS) {
      return;
    }
    const ds = new Cesium.CustomDataSource('point-select-overlay');
    this.viewer.dataSources.add(ds);
    // 常に最上位へ
    this.viewer.dataSources.raiseToTop(ds);
    this._selectOverlayDS = ds;
  }
  _updateSelectOverlay(selected) {
    if (!this._selectOverlayDS) {
      return;
    }
    const ds = this._selectOverlayDS;
    ds.entities.removeAll();  // 以前のハイライトをクリア
    if (!selected) {
      return;
    }
    const px = (selected._origPixelSize ?? 12);
    // 外側のハロー （輪郭だけ）
    ds.entities.add({
      position: selected.position,
      point: new Cesium.PointGraphics({
        pixelSize: px + 6,
        color: Cesium.Color.YELLOW.withAlpha(0.0),
        outlineColor: Cesium.Color.YELLOW,
        outlineWidth: 3,
        disableDepthTestDistance: Number.POSITIVE_INFINITY
      }),
      _springOverlay: true
    });
    // 中心の点（黄色）
    ds.entities.add({
      position: selected.position,
      point: new Cesium.PointGraphics({
        pixelSize: px + 2,
        color: Cesium.Color.YELLOW,
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 1,
        disableDepthTestDistance: Number.POSITIVE_INFINITY
      }),
      _springOverlay: true
    });
    // 念のため毎回一番上へ
    this.viewer.dataSources.raiseToTop(ds);
  }
  _styleEntities(ds) {
    if (!window.d3 || !d3.forceSimulation) {
      console.warn('[PointGeoJSONLayer] d3 (d3-force) が見つかりません。<script src="https://unpkg.com/d3@7/dist/d3.min.js"></script> を読み込んでください。');
    }
    const t = Cesium.JulianDate.now();
    const {
      font = '600 16px system-ui, -apple-system, "Segoe UI", Roboto, "Hiragino Sans", "Noto Sans JP", sans-serif',
      pixelSize = 12,
      color = '#1976d2',
      outlineColor = '#ffffff',
      outlineWidth = 1.5,
      labelProp = 'name',
      labelMaxVisibleDistance = 200_000 // 200km まで表示
      // labelFadeNear = 60_000,           // 60km で不透明1.0
      // labelFadeFar  = 220_000           // 220km で透明0.0
    } = this.options;
    this._labels = [];
    for (const e of ds.entities.values) {
      e.billboard = undefined;  // 既定の billboard が残っていると青い四角が出ることがあるので明示的に無効化
      e.point = new Cesium.PointGraphics({
        pixelSize,
        color: Cesium.Color.fromCssColorString(color),
        outlineColor: Cesium.Color.fromCssColorString(outlineColor),
        outlineWidth,
        disableDepthTestDistance: Number.POSITIVE_INFINITY
      });
      const txt = e.properties?.[labelProp]?.getValue?.(t) || '';
      const html = this._buildInfoHtml(e.properties); // InfoBox に渡す HTML
      e.description = new Cesium.ConstantProperty(html);
      e._springPoint = true;  // このレイヤのポイントである目印
      e._origPixelSize = pixelSize; // 復元用の元スタイル
      e._origColorCss  = color;
      // ラベル
      const pxProp = new Cesium.ConstantProperty(new Cesium.Cartesian2(0, 0));
      e._springPixelOffset = pxProp;
      // 距離しきい値＆フェードを適用
      const distanceCond = new Cesium.DistanceDisplayCondition(0.0, labelMaxVisibleDistance);
      // const fade = new Cesium.NearFarScalar(labelFadeNear, 1.0, labelFadeFar, 0.0);
      e.label = new Cesium.LabelGraphics({
        text: txt,
        font,
        fillColor: Cesium.Color.WHITE,
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 3,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
        verticalOrigin: Cesium.VerticalOrigin.BASELINE, // ベースライン基準
        pixelOffset: pxProp,
        show: false,  // 初期は隠す （flyTo の邪魔をしない）
        distanceDisplayCondition: distanceCond,
        // translucencyByDistance: fade,
        // pixelOffsetScaleByDistance: new Cesium.NearFarScalar(labelFadeNear, 1.0, labelFadeFar, 0.8),
        disableDepthTestDistance: Number.POSITIVE_INFINITY
      });
      // リーダー線
      const lineState = { x: null, y: null }; // 画面座標 （左下原点）
      e._springLineState = lineState;
      e.polyline = new Cesium.PolylineGraphics({
        positions: new Cesium.CallbackProperty((time) => {
          const p0 = e.position?.getValue?.(time);
          if (!p0 || lineState.x == null) {
            return [p0, p0];
          }
          const p1 = this._screenToWorld(this.viewer.scene, lineState.x, lineState.y) || p0;
          return [p0, p1];
        }, false),
        width: 0.5,
        material: Cesium.Color.WHITE.withAlpha(0.85),
        clampToGround: false,
        show: false,  // 初期は隠す
        distanceDisplayCondition: distanceCond  // 高高度では自動非表示
      });
      // レイアウト対象として記録
      this._labels.push({ entity: e, text: txt, font });
    }
    // クリック選択時
    if (!this._selectionHooked && this.viewer) {
      this._selectionHooked = true;
      this._ensureSelectOverlay();
      const viewer = this.viewer;
      viewer.selectedEntityChanged.addEventListener((selected) => {
        // 直前の選択を元に戻す
        if (this._lastSelected && this._lastSelected._springPoint && this._lastSelected.point) {
          const ent = this._lastSelected;
          const sz = ent._origPixelSize ?? (this.options.pixelSize ?? 12);
          ent.point.pixelSize = sz;
          ent.point.color = Cesium.Color.fromCssColorString(ent._origColorCss ?? (this.options.color ?? '#1976d2'));
        }
        // 今回選択を強調
        if (selected && selected._springPoint && selected.point) {
          const base = selected._origPixelSize ?? (this.options.pixelSize ?? 12);
          selected.point.pixelSize = Math.round(base * 1.0);
          selected.point.color = Cesium.Color.YELLOW;
        }
        this._updateSelectOverlay(selected && selected._springPoint ? selected : null); // 最上位オーバーレイを更新
        this._lastSelected = selected || null;
      });
    }
    // SelectionIndicator の計算をシンボル位置に差し替え
    if (!this._siPatched && this.viewer?.selectionIndicator?.viewModel) {
      this._siPatched = true;
      const vm = this.viewer.selectionIndicator.viewModel;
      const scene = this.viewer.scene;
      vm.computeScreenSpacePosition = (time, result) => {
        const sel = this.viewer.selectedEntity;
        if (!sel) {
          return undefined;
        }
        // 必ずシンボルの位置を使う （ラベルや polyline をクリックしても point の中心に固定）
        const anchor = sel;
        const p = anchor.position && anchor.position.getValue(time);
        if (!p) {
          return undefined;
        }
        const win = Cesium.SceneTransforms.worldToWindowCoordinates(scene, p, result);
        if (!win) {
          return undefined;
        }
        return win;
      };
    }
    // レイアウト (d3 で配置計算)
    if (!this._layoutHooked && this.viewer) {
      this._layoutHooked = true;
      const scene = this.viewer.scene;
      const layoutOnceWithD3 = () => {
        if (!window.d3 || !d3.forceSimulation) {
          return; // d3 未読込ならスキップ
        }
        const canvas = scene.canvas;
        const W = canvas.clientWidth;
        const H = canvas.clientHeight;
        if (!W || !H) {
          return;
        }
        const time = Cesium.JulianDate.now();
        const baseR = this._computeLabelRadius(this.options.pixelSize ?? 12);
        const items = this._labels.map(d => {
          const pos = d.entity.position?.getValue?.(time);
          const win = pos && Cesium.SceneTransforms.worldToWindowCoordinates(scene, pos);
          if (!win) {
            return null;
          }
          const [w, h] = this._measure(d.text, d.font);
          return {
            entity: d.entity,
            text: d.text,
            font: d.font,
            ax: win.x,
            ay: win.y,
            w,
            h
          };
        }).filter(Boolean);
        if (items.length === 0) {
          return;
        }
        // d3-force ノード構築
        // アンカー （位置固定） とラベル （位置可動） に分ける
        const anchorNodes = items.map((d, i) => ({
          id: `a${i}`,
          fx: d.ax,
          fy: d.ay
        }));
        const labelNodes = items.map((d, i) => ({
          id: `l${i}`,
          // 初期位置はアンカーの少し上
          x: d.ax,
          y: d.ay + baseR,
          w: d.w,
          h: d.h,
          r: 0.5 * Math.hypot(d.w, d.h),  // 矩形を円で近似
          itemIndex: i
        }));
        // シンボル （障害物） を円として扱う
        const obstacles = items.map((d, i) => ({
          id: `o${i}`,
          x: d.ax,
          y: d.ay,
          r: Math.ceil(this._computeLabelRadius(this.options.pixelSize ?? 12))
        }));
        // アンカーとのバネ （ラベルが離れすぎないように）
        const links = labelNodes.map((ln, i) => ({
          source: ln.id,
          target: anchorNodes[i].id,
          distance: baseR
        }));
        const nodes = [...anchorNodes, ...labelNodes];
        // ID → ノード参照
        const byId = new Map(nodes.map(n => [n.id, n]));
        // d3-force 構築
        const sim = d3.forceSimulation(nodes)
          .alphaDecay(0.15)
          .velocityDecay(0.4)
          .force('link', d3.forceLink(links)
            .id(d => d.id)
            .distance(l => l.distance)
            .strength(0.25))
          .force('collide', d3.forceCollide(n => (n.r || 0)).iterations(2))
          .force('bounds', () => {
            // 画面外に出ないように拘束
            const m = 8;
            for (const n of labelNodes) {
              if (n.x < m) {
                n.x = m;
              }
              if (n.y < m) {
                n.y = m;
              }
              if (n.x > W - m) {
                n.x = W - m;
              }
              if (n.y > H - m) {
                n.y = H - m;
              }
            }
          })
          .stop();
        // 障害物 （シンボル円） との衝突回避 （簡易カスタムフォース）
        const obstacleForce = () => {
          for (const n of labelNodes) {
            for (const o of obstacles) {
              const dx = n.x - o.x;
              const dy = n.y - o.y;
              const d = Math.hypot(dx, dy) || 1;
              const min = (n.r || 0) + o.r;
              if (d < min) {
                const k = (min - d) * 0.6;  // 押し出し強度
                n.x += (dx / d) * k;
                n.y += (dy / d) * k;
              }
            }
          }
        };
        // 所定 tick 分だけ同期実行 （途中経過は表示しない）
        const TICKS = 220;  // 負荷に応じて調整
        for (let i = 0; i < TICKS; i++) {
          obstacleForce();
          sim.tick();
        }
        // 計算結果を Cesium ラベル／線へ反映 （このタイミングで表示）
        for (const ln of labelNodes) {
          const idx = ln.itemIndex;
          const it = items[idx];
          const ent = it.entity;
          const x = ln.x, y = ln.y;
          // ラベル矩形 （下原点）
          const rect = {
            top: y + it.h,
            left: x - it.w / 2,
            bottom: y,
            right: x + it.w / 2
          };
          // text-anchor 相当 （Cesium HorizontalOrigin）
          const hOrigin = this._hAnchorFrom(x - it.ax);
          // pixelOffset （window 座標系： +Y は上方向）
          ent._springPixelOffset.setValue(new Cesium.Cartesian2(x - it.ax, y - it.ay));
          ent.label.horizontalOrigin = hOrigin;
          ent.label.verticalOrigin = Cesium.VerticalOrigin.BASELINE;
          ent.label.show = true;
          // リーダー線 （アンカーからラベル矩形の最近点）
          const [lx, ly] = this._nearestPointOnRect(it.ax, it.ay, rect);
          if (Math.hypot(lx - it.ax, ly - it.ay) > 6) {
            ent._springLineState.x = lx;
            ent._springLineState.y = ly;
            ent.polyline.show = true;
          } else {
            // 短いときは省略
            ent._springLineState.x = null;
            ent._springLineState.y = null;
            ent.polyline.show = false;
          }
        }
      };
      // postRender 毎  カメラ静止後のみレイアウト実行
      this._layoutStepRef = () => {
        const now = performance.now();
        const cam = this._cameraState(scene);
        const moved = !this._sameCam(cam, this._camLast);
        this._camLast = cam;
        if (moved) {
          this._camMovedAt = now;
          // 移動中は途中経過を出さない (= 常に非表示)
          for (const d of this._labels) {
            const e = d.entity;
            if (e?.label) {
              e.label.show = false;
            }
            if (e?.polyline) {
              e.polyline.show = false;
            }
          }
          return;
        }
        if (now - this._camMovedAt >= this._camIdleMs) {
          layoutOnceWithD3();
        }
      };
      scene.postRender.addEventListener(this._layoutStepRef);
      // 初期 flyTo 完了後 （= 静止後） に表示される
      try {
        scene.requestRender?.();
      } catch {
      }
    }
  }
  _destroy() {
    try {
      if (this._layoutHooked && this.viewer?.scene && this._layoutStepRef) {
        this.viewer.scene.postRender.removeEventListener(this._layoutStepRef);
      }
    } catch {
    }
    this._layoutHooked = false;
    this._layoutStepRef = null;
    try {
      for (const d of this._labels || []) {
        const e = d.entity;
        if (!e) {
          continue;
        }
        if (e.label) {
          e.label = undefined;
        }
        if (e.polyline) {
          e.polyline = undefined;
        }
        if (e._springPixelOffset) {
          e._springPixelOffset = undefined;
        }
        if (e._springLineState) {
          e._springLineState = undefined;
        }
      }
    } catch {
    }
    try {
      if (this._selectOverlayDS && this.viewer) {
        this.viewer.dataSources.remove(this._selectOverlayDS, true);
      }
    } catch {
    }
    this._selectOverlayDS = null;
    this._labels = [];
    super._destroy?.();
  }
}