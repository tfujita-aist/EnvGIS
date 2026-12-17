import { setCesiumToken } from './config.js';
import { menu } from './menu.js';
import { createMap } from './map/map.js'
import { initLegend } from './legend.js';

// Cesium トークン
setCesiumToken();
// 地図生成
const { viewer, layerManager } = createMap('main', { readout: document.getElementById('main_position') });
Object.assign(window, { __viewer: viewer, __LM: layerManager });
console.info('[debug] window.__viewer set?', !!window.__viewer);
// メニュー
menu();
// 凡例
initLegend({
  container: document.getElementById('legendPanel'),
});