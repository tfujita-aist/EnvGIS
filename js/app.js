import { setCesiumToken } from './config.js';
import { menu } from './menu.js';
import { createMap } from './map/map.js'

setCesiumToken();

menu();

createMap('main', { readout: document.getElementById('main_position') });
createMap('sub', { readout: document.getElementById('sub_position') });