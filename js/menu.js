import { emit } from './listener.js';
import { state } from './state.js';
import { LAYERS } from './layers.config.js';

export function menu() {
  // ドロワー開閉
  const fab = document.getElementById('menuFab');
  const scrim = document.getElementById('menuScrim');
  const drawer = document.getElementById('menuDrawer');
  const closeBtn = document.getElementById('menuClose');
  const open = () => {
    if (!scrim || !drawer) {
      return;
    }
    scrim.hidden = false;
    drawer.hidden = false;
    drawer.setAttribute('aria-hidden', 'false');
    closeBtn?.focus?.();
  };
  const close = (ev) => {
    if (ev) {
      ev.stopPropagation();
    }
    if (!scrim || !drawer) {
      return;
    }
    scrim.hidden = true;
    drawer.hidden = true;
    drawer.setAttribute('aria-hidden', 'true');
    fab?.focus?.();
  };
  // 初期状態は必ず閉じる
  if (scrim) {
    scrim.hidden = true;
  }
  if (drawer) {
    drawer.hidden = true;
  }
  fab?.addEventListener('click', (e) => {
    e.stopPropagation();
    open();
  });
  closeBtn?.addEventListener('click', close);
  scrim?.addEventListener('click', close);
  // ドロワー内部クリックは閉じない
  drawer?.addEventListener('click', (e) => e.stopPropagation());
  // ESC で閉じる
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      close();
    }
  });
  // メニュー本体
  const root = document.getElementById('menu');
  if (!root) {
    return;
  }
  const group = (title) => {
    const box = document.createElement('div');
    box.className = 'group';
    const b = document.createElement('b');
    b.textContent = title;
    box.appendChild(b);
    root.appendChild(box);
    return box;
  };
  const gLayers = group('レイヤ');
  const gCamera = group('カメラ');
  const gGrid = group('グリッド');
  const gNowc = group('月間累積降水量');
  // 各ボタン
  const addBtn = (parent, id, label, onClick) => {
    const btn = document.createElement('button');
    btn.id = id;
    btn.className = 'btn btn-off';
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    parent.appendChild(btn);
    return btn;
  };
  const setBtnUIRaw = (btn, on) => {
    btn.classList.toggle('btn-on', !!on);
    btn.classList.toggle('btn-off', !on);
  };
  // レイヤ
  const LAYER_GROUPS = [
    {
      title: '地点',
      items: [
        ['spring_water', '湧水']
        // ['sites', 'ポイント']
      ]
    },
    {
      title: '河川',
      items: [
        ['streams-nakagawa', '那珂川']
        // ['streams-tochigi', '栃木県']
      ]
    },
    {
      title: '流域',
      items: [
        ['watershed-outline-nakagawa', '那珂川（外周）'],
        ['watershed-mesh-nakagawa', '那珂川（メッシュ）']
        // ['watershed-tochigi', '栃木県（メッシュ）']
      ]
    },
    {
      title: '行政区域',
      items: [
        ['admin-tochigi-2019', '栃木県']
      ]
    },
    {
      title: '疏水',
      items: [
        ['nasu-sosui', '那須']
      ]
    },
    {
      title: '地表水',
      items: [
        ['spinup02olf', '疎水なし'],
        ['spinup03olf', '疎水あり']
      ]
    },
    {
      title: '地下水',
      items: [
        ['spinup02pm', '疎水なし'],
        ['spinup03pm', '疎水あり']
      ]
    },
    {
      title: '気象',
      items: [
        ['jma_nowc', '月間累積降水量']
      ]
    }
  ];
  // LAYERS に存在しない ID は自動スキップ
  const exists = new Set(LAYERS.map(l => l.id));
  // ボタン参照を保持 （外部更新を UI に反映するため）
  const btnRefs = new Map();
  const setBtnUI = (id, on) => {
    const btn = btnRefs.get(id);
    if (!btn) {
      return;
    }
    btn.classList.toggle('btn-on', !!on);
    btn.classList.toggle('btn-off', !on);
  };
  // レイヤ内のセクション描画
  for (const sec of LAYER_GROUPS) {
    // セクション （小見出し）
    const secBox = document.createElement('div');
    secBox.className = 'group';
    const head = document.createElement('b');
    head.textContent = sec.title;
    secBox.appendChild(head);
    // アイテム
    for (const [id, label] of sec.items) {
      if (!exists.has(id)) {
        continue; // 未実装のレイヤは非表示
      }
      const btn = addBtn(secBox, `toggle-${id}`, label, () => {
        const path = idPath(id);
        if (path) {
          const curr = getDeep(state, path);
          setDeep(state, path, !curr);
        }
        const on = getDeep(state, path);
        setBtnUI(id, on);
        emit('map:layer:visible', { id, on });
      });
      btnRefs.set(id, btn);
      // 初期状態の反映
      const path = idPath(id);
      setBtnUI(id, getDeep(state, path));
    }
    gLayers.appendChild(secBox);
  }
  // カメラ
  addBtn(gCamera, 'flyToNasu', '那須', () => emit('map:camera:flyTo:position', {lon: 140.0, lat: 36.98, height: 62400}));
  // addBtn(gCamera, 'flyToTochigi', '栃木', () => emit('map:camera:flyTo:id', 'admin-tochigi-2019'));
  addBtn(gCamera, 'flyToTochigi', '栃木', () => emit('map:camera:flyTo:position', {lon: 139.83, lat: 36.67, height: 158000}));
  addBtn(gCamera, 'resetView', 'ビューリセット', () => emit('map:camera:flyTo:home',{}));
  // グリッド
  const latlon = addBtn(gGrid, 'toggleLatLon', 'Lat/Lon', () => {
    const v = !state.map.grid.latlon;
    state.map.grid.latlon = v;
    setBtnUIRaw(latlon, v);
    emit('map:grid:setLatLon', v);
  });
  const xy = addBtn(gGrid, 'toggleXY', 'XY', () => {
    const v = !state.map.grid.xy;
    state.map.grid.xy = v;
    setBtnUIRaw(xy, v);
    emit('map:grid:setXY', v);
  });
  setBtnUIRaw(latlon, !!state.map.grid.latlon);
  setBtnUIRaw(xy, !!state.map.grid.xy);
  // 月間累積降水量 月選択
  const jmaLayer = LAYERS.find(l => l.id === 'jma_nowc');
  const months = (jmaLayer?.options?.availableMonths && jmaLayer.options.availableMonths.length) ? jmaLayer.options.availableMonths : ['2025-09', '2025-10'];
  const fm = document.createElement('div');
  fm.className = 'months';
  months.forEach((ym, i) => {
    const id = `month-${ym}`;
    const lab = document.createElement('label');
    lab.className = 'month-chip';
    const ip = document.createElement('input');
    ip.type = 'radio';
    ip.name = 'jma-month';
    ip.value = ym;
    ip.id = id;
    if (i === 0) {
      ip.checked = true;
    }
    const sp = document.createElement('span');
    sp.textContent = ym;
    lab.append(ip, sp);
    fm.appendChild(lab);
    ip.addEventListener('change', () => {
      // jma_nowc レイヤに “対象月” を通知
      emit('map:layer:raster:jma_nowc:setMonth', { yearMonth: ym });
    });
  });
  gNowc.appendChild(fm);
  // ヘルパー
  function idPath(id) {
    // state の構造に合わせて ID → パスを解決
    switch(id) {
      case 'spring_water' :
        return 'map.layer.point.spring_water';
      // case 'sites' :
      //   return 'map.layer.point.sites';
      case 'nasu-sosui' :
        return 'map.layer.line.nasu_sosui';
      // case 'streams-tochigi' :
      //   return 'map.layer.line.streams.tochigi';
      case 'streams-nakagawa' :
        return 'map.layer.line.streams.nakagawa';
      // case 'watershed-tochigi' :
      //   return 'map.layer.polygon.watershed.tochigi';
      case 'watershed-mesh-nakagawa' :
        return 'map.layer.polygon.watershed.nakagawa';
      case 'watershed-outline-nakagawa' :
        return 'map.layer.line.nakagawa_outline';
      case 'admin-tochigi-2019' :
        return 'map.layer.polygon.admin.tochigi';
      case 'spinup02olf' :
        return 'map.layer.line.spinup02olf';
      case 'spinup02pm' :
        return 'map.layer.line.spinup02pm';
      case 'spinup03olf' :
        return 'map.layer.line.spinup03olf';
      case 'spinup03pm' :
        return 'map.layer.line.spinup03pm';
      case 'jma_nowc' :
        return 'map.layer.image.jma.nowc';
      default :
        return null;
    }
  }
  function getDeep(obj, path) {
    return path.split('.').reduce((o, k) => o && o[k], obj);
  }
  function setDeep(obj, path, val) {
    const keys = path.split('.');
    let o = obj;
    for (let i = 0; i < keys.length - 1; i++) {
      o = o[keys[i]];
    }
    o[keys[keys.length - 1]] = val;
  }
}