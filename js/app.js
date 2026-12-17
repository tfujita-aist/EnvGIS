import { setCesiumToken } from './config.js';
import { menu } from './menu.js';
import { createMap } from './map/map.js'

setCesiumToken();

menu();

// createMap('main', { readout: document.getElementById('main_position') });
// createMap('sub', { readout: document.getElementById('sub_position') });

const { viewer, layerManager } = createMap('main', { readout: document.getElementById('main_position') });
Object.assign(window, { __viewer: viewer, __LM: layerManager });
console.info('[debug] window.__viewer set?', !!window.__viewer);