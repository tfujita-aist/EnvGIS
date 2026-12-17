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
  });
  // 2D/3D 切替やリサイズ時にも上寄せを再適用
  window.addEventListener('resize', reapplyTopAlign);
  viewer.scene.morphComplete.addEventListener(reapplyTopAlign);
  // レイヤ管理
  const layerManager = new LayerManager(viewer);
  layerManager.registerMany(LAYERS);
  (async () => {
    await layerManager.init();
    await layerManager.flyToHome();
  })().catch(console.error);
  // 地下可視化
  const UNDERGROUND_IDS = LAYERS.filter(l => l?.options?.underground?.enabled).map(l => l.id);
  const defaultUndOptions = (LAYERS.find(l => l?.options?.underground?.enabled)?.options?.underground) || {};
  function recomputeUnderground() {
    // state を頼りに「地下レイヤが1つでもONか」を判定
    const want = (state.map.layer.line?.spinup02pm || false)
              || (state.map.layer.line?.spinup03pm || false);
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
  window.addEventListener('resize', () => {
    try { 
      resize();
    } catch {
    }
  });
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