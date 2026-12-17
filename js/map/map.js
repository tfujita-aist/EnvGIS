import { createCesiumViewer } from './cesium/viewer.js';
import { on } from '../listener.js';
import { state } from '../state.js';
import { LayerManager } from './cesium/layer-manager.js';
import { LAYERS } from '../layers.config.js';
import { registerGeoJsonCrsAliases } from './cesium/crs-alias.js';
import { setUnderground } from './cesium/underground.js';

export function createMap(mapRoot, { readout = null }) {
  registerGeoJsonCrsAliases();
  const {
    viewer,
    setLatLonGrid,
    setXYGrid,
    resize,
    destroy
  } = createCesiumViewer(mapRoot, {
    onMouseMove(pos) {
      if (pos && pos.valid) {
        readout && (readout.textContent = `緯度 ${pos.latitude.toFixed(6)}°　経度 ${pos.longitude.toFixed(6)}°　標高 ${(Number.isFinite(pos.height) ? Math.round(pos.height) + 'm' : '-m')}`);
      } else {
        readout && (readout.textContent = '緯度 -°　経度 -°　標高 -m');
      }
    }
  });
  // Cesium ベースレイヤーピッカーのドロップダウンを最前面に持ち上げる （凡例より上に）
  function elevateBaseLayerDropdown(v) {
    try {
      const root = v?.container;
      if (!root) {
        return;
      }
      // ベースレイヤーピッカーのドロップダウン
      const dd = root.querySelector('.cesium-baseLayerPicker-dropDown');
      if (!dd) {
        return;
      }
      // トグルボタン（位置計算用）
      const btn = root.querySelector('.cesium-baseLayerPicker-selected, .cesium-baseLayerPicker-button') || root.querySelector('.cesium-baseLayerPicker');
      // body 直下へ“移設”してスタッキング制約を外す
      if (dd.parentElement !== document.body) {
        document.body.appendChild(dd);
      }
      Object.assign(dd.style, {
        position: 'fixed',
        zIndex: '5000',
        right: '12px',
        top: 'calc(var(--legend-offset, 126px) + 40px)'
      });
      // 表示位置をボタンの直下に追従
      const place = () => {
        const r = btn?.getBoundingClientRect?.();
        if (r) {
          dd.style.right = Math.max(12, Math.round(window.innerWidth - r.right)) + 'px';
          dd.style.top = Math.round(r.bottom + 8) + 'px';
        }
      };
      place();
      // 開閉やリサイズ時にも再配置
      const mo = new MutationObserver(place);
      mo.observe(dd, { attributes: true, attributeFilter: ['class', 'style'] });
      window.addEventListener('resize', place);
    } catch {
    }
  }
  // Cesium infoBox をを最前面に持ち上げる （凡例より上に）
  function elevateInfoBox(v) {
    const root = v?.container;
    if (!root) {
      return;
    }
    const computeTopOffset = () => {
      // ヘッダ + Cesiumツールバー高さ （凡例のオフセットと整合）
      const headerH = document.getElementById('header')?.getBoundingClientRect()?.height ?? 56;
      const tb = root.querySelector('.cesium-viewer-toolbar');
      const tbH = tb ? (tb.getBoundingClientRect().height + 8) : 0;
      return Math.round(headerH + tbH);
    };
    const elevate = (box) => {
      if (!box) {
        return;
      }
      // stacking 制約を外すため body 直下へ移設
      if (box.parentElement !== document.body) {
        document.body.appendChild(box);
      }
      // コンテナは右上に固定
      Object.assign(box.style, {
        position: 'fixed',  // ビューポート基準
        zIndex: '4500', // 凡例 (z=1500) より上、ピッカードロップ (z=5000) より下
        right: '12px',  // 右端から 12px
        top: computeTopOffset() + 'px',
        width: 'auto',
        height: 'auto'
      });
      // 内側の本体に幅・アンカーを明示 （Safari などで 1px になるのを防ぐ）
      const panel = box.querySelector('.cesium-infoBox');
      if (panel) {
        const w = Math.max(300, Math.round(panel.getBoundingClientRect().width) || 320);
        Object.assign(panel.style, {
          position: 'absolute', // 既定を維持
          width: w + 'px',
          maxWidth: 'min(440px, 42vw)',
          left: 'auto', // left/bottom を無効化し、右上基準に
          bottom: 'auto',
          right: '0',
          top: '0'
        });
        // 画面高に収まるよう最大高さも指定
        const placeMaxH = () => {
          const topPx = parseFloat(box.style.top) || toolbarTop();
          panel.style.maxHeight = `calc(100vh - ${topPx + 20}px)`;
        };
        placeMaxH();
        // サイズや可視切替で再計算
        if ('ResizeObserver' in window) {
          new ResizeObserver(placeMaxH).observe(panel);
        }
      }
      // レイアウト変化時にも追従
      const place = () => {
        box.style.top = computeTopOffset() + 'px';
      };
      // 可視化クラスの付け外しや style 変化で再配置
      const mo = new MutationObserver(place);
      mo.observe(box, { attributes: true, attributeFilter: ['class', 'style'] });
      // ウィンドウ／レイアウト変化時にも追従
      window.addEventListener('resize', place);
    };
    // すでに存在すれば即 elevate、まだなら動的生成を監視
    const tryElevate = () => {
      const box = root.querySelector('.cesium-viewer-infoBoxContainer');
      if (box) {
        elevate(box);
        return true;
      }
      return false;
    };
    if (tryElevate()) {
      return;
    }
    const obs = new MutationObserver(() => {
      if (tryElevate()) {
        obs.disconnect();
      }
    });
    obs.observe(root, { childList: true, subtree: true });
  }
  // viewer 生成直後／初期化後に適用
  requestAnimationFrame(() => {
    elevateBaseLayerDropdown(viewer);
    elevateInfoBox(viewer);
  });
  // 凡例の上端を ヘッダー + Cesium ツールバー の高さに自動追従
  // （CSSの .legend-panel { top: var(--legend-offset); } で使用）
  function updateLegendOffset() {
    try {
      const headerH = document.getElementById('header')?.getBoundingClientRect()?.height ?? 56;
      const tb = viewer?.container?.querySelector('.cesium-viewer-toolbar');
      const tbH = tb ? (tb.getBoundingClientRect().height + 12) : 0; // 少し余白
      const px = Math.round(headerH + tbH);
      document.documentElement.style.setProperty('--legend-offset', px + 'px');
    } catch {
    }
  }
  // 2D の黒帯を上寄せ （上揃え） にする
  function topAlignWorldIn2D(v) {
    const scene = v.scene;
    if (scene.mode !== Cesium.SceneMode.SCENE2D) {
      return;
    }
    const canvas = scene.canvas;
    const viewAR = canvas.clientWidth / canvas.clientHeight;  // 画面アスペクト比
    const lonSpan = Cesium.Math.TWO_PI;                        // 360°
    const latSpan = lonSpan / Math.max(1e-6, viewAR);         // 画面にフィットする緯度幅
    const north = Cesium.Math.PI_OVER_TWO;                    // +90°
    const south = Math.max(-Cesium.Math.PI_OVER_TWO, north - latSpan);
    v.camera.setView({
      destination: new Cesium.Rectangle(-Math.PI, south, Math.PI, north)
    });
  }
  const reapplyTopAlign = () => {
    if (viewer?.scene?.mode === Cesium.SceneMode.SCENE2D) {
      topAlignWorldIn2D(viewer);
      viewer.scene.requestRender?.();
    }
    updateLegendOffset(); // 表示モードの変更後にも凡例オフセットを再計算
  };
  // 初期表示の設定
  (async () => {
    try {
      viewer.scene.morphTo2D(0);  // 2D 地図
      topAlignWorldIn2D(viewer);  // 上寄せ
      const BASE_MAP_ASSET_ID = 3954; // Sentinel-2 の Asset ID
      const picker = viewer.baseLayerPicker?.viewModel;
      if (picker) {
        // BaseLayerPicker の UI も Sentinel とする
        let vm = picker.imageryProviderViewModels.find(v => /sentinel/i.test(v.name));
        if (!vm) {
          vm = new Cesium.ProviderViewModel({
            name: 'Sentinel-2',
            tooltip: 'Sentinel-2 cloudless (Cesium ion)',
            category: 'Cesium ion',
            creationFunction: () => Cesium.IonImageryProvider.fromAssetId(BASE_MAP_ASSET_ID)
          });
          picker.imageryProviderViewModels.unshift(vm);
        }
        picker.selectedImagery = vm;  // UI 上も Sentinel-2 を選択状態に
      } else {
        // Picker を使っていない場合は直接差し替え
        viewer.imageryLayers.removeAll(false);
        const provider = await Cesium.IonImageryProvider.fromAssetId(BASE_MAP_ASSET_ID);
        viewer.imageryLayers.addImageryProvider(provider);
      }
      viewer.scene.requestRender();
      requestAnimationFrame(updateLegendOffset);  // ベースレイヤ設定後に一度更新 （ツールバーの高さが安定してから）
    } catch (e) {
      console.error('[init base-map]', e);
    }
  })();
  // レイアウト描画完了後にリサイズ＆レンダ要求
  requestAnimationFrame(() => {
    try {
      resize();
    } catch {
    }
    try {
      viewer.scene.requestRender();
    } catch {
    }
    updateLegendOffset(); // 初回描画後にも凡例オフセットを合わせる
  });
  // 2D/3D 切替やリサイズ時にも上寄せ・凡例を再適用
  window.addEventListener('resize', () => {
    try {
      resize();
    } catch {
    }
    updateLegendOffset();
  });
  viewer.scene.morphComplete.addEventListener(reapplyTopAlign);
  // レイヤ管理
  const layerManager = new LayerManager(viewer);
  layerManager.registerMany(LAYERS);
  (async () => {
    await layerManager.init();
    await layerManager.flyToHome();
    updateLegendOffset(); // レイヤ初期化後にも凡例オフセットを合わせる
  })().catch(console.error);
  // 地下可視化
  const UNDERGROUND_IDS = LAYERS.filter(l => l?.options?.underground?.enabled).map(l => l.id);
  const defaultUndOptions = (LAYERS.find(l => l?.options?.underground?.enabled)?.options?.underground) || {};
  function recomputeUnderground() {
    // state を頼りに「地下レイヤが1つでもONか」を判定
    const want = (state.map.layer.line?.spinup02pm || false) || (state.map.layer.line?.spinup03pm || false);
    setUnderground(viewer, want, defaultUndOptions);
  }
  // カメラ移動
  function flyTo({
    lon,
    lat,
    height,
    heading,
    pitch,
    roll,
    duration
  }) {
    const opts = {
      destination: Cesium.Cartesian3.fromDegrees(lon, lat, height)
    };
    const hasHeading = heading !== undefined;
    const hasPitch = pitch !== undefined;
    const hasRoll = roll !== undefined;
    if (hasHeading || hasPitch || hasRoll) {
      opts.orientation = {};
      if (hasHeading) {
        opts.orientation.heading = Cesium.Math.toRadians(heading);
      }
      if (hasPitch) {
        opts.orientation.pitch = Cesium.Math.toRadians(pitch);
      }
      if (hasRoll) {
        opts.orientation.roll = Cesium.Math.toRadians(roll);
      }
    }
    if (duration !== undefined) {
      opts.duration = duration;
    }
    return viewer.camera.flyTo(opts);
  }
  // 高解像度降水ナウキャストの時刻設定
  async function setTime({ isoString }) {
    try {
      if (!state.map.layer.image.jma.nowc) {
        return; // レイヤが OFF なら何もしない
      }
      const layer = layerManager.layers.get('jma_nowc');
      if (!layer) {
        return;
      }
      if (layer?.setTime) {
        await layer.setTime(isoString);
      }
    } catch (e) {
      console.error(e);
    }
  }
  // 高解像度降水ナウキャストのデータモード設定
  async function setJmaNowcMode({ mode }) {
    try {
      const layer = layerManager.layers.get('jma_nowc');
      if (!layer) {
        return;
      }
      if (layer?.setMode) {
        await layer.setMode(mode);
      }
    } catch (e) {
      console.error(e);
    }
  }
  // 高解像度降水ナウキャストの時刻カタログ設定
  async function setJmaNowcTimeCatalog(payload) {
    try {
      const layer = layerManager.layers.get('jma_nowc');
      if (!layer) {
        return;
      }
      if (layer?.setTimeCatalog) {
        await layer.setTimeCatalog(payload);
      }
    } catch (e) {
      console.error(e);
    }
  }
  // 月間累積降水量 対象月の設定 （YYYY-MM を受け取る）
  async function setJmaNowcMonth({ yearMonth }) {
    try {
      const layer = layerManager.layers.get('jma_nowc');
      if (!layer) {
        return;
      }
      if (layer?.setMonth) {
        await layer.setMonth(yearMonth);
      } else if (layer?.setTime) {
        // 代替 ( 1 日 0 時を擬似時刻として渡す）
        const iso = `${yearMonth}-01T00:00:00Z`;
        await layer.setTime(iso);
      }
    } catch (e) {
      console.error(e);
    }
  }
  // UIイベント
  on('map:layer:visible', ({id, on}) => {
    layerManager.setVisible(id, on);
    // 地下レイヤの可視状態が変わったらグローバル設定を更新
    if (UNDERGROUND_IDS.includes(id)) {
      recomputeUnderground();
    }
  });
  on('map:layer:opacity', ({id, alpha}) => layerManager.setOpacity(id, alpha));
  on('map:camera:flyTo:id', (id) => layerManager.flyTo(id));
  on('map:camera:flyTo:position', (p) => flyTo(p));
  on('map:camera:flyTo:home', () => layerManager.flyToHome());
  on('map:grid:setLatLon', (on) => setLatLonGrid(!!on));
  on('map:grid:setXY', (on) => setXYGrid(!!on));
  on('map:time', setTime);
  on('map:layer:raster:jma_nowc:setMode', setJmaNowcMode);
  on('map:layer:raster:jma_nowc:setTimeCatalog', setJmaNowcTimeCatalog);
  on('map:layer:raster:jma_nowc:setMonth', setJmaNowcMonth);
  window.addEventListener('beforeunload', () => {
    try { 
      destroy();
    } catch {
    }
  });
  // デバッグや外部からアクセスできるように返す
  return {
    viewer,
    layerManager,
    setLatLonGrid,
    setXYGrid,
    resize,
    destroy
  };
}