import { createCesiumViewer } from './cesium/viewer.js';
import { on } from '../listener.js';
import { LayerManager } from './cesium/layer-manager.js';
import { LAYERS } from '../layers.config.js';
import { registerGeoJsonCrsAliases } from './cesium/crs-alias.js';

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
  // レイヤ
  const layerManager = new LayerManager(viewer);
  layerManager.registerMany(LAYERS);
  (async () => {
    await layerManager.init();
    await layerManager.flyToHome();
  })().catch(console.error);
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
  on('map:layer:visible', ({id, on}) => layerManager.setVisible(id, on));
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
}