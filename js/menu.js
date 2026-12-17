import { emit } from './listener.js';
import { state } from './state.js';
import { LAYERS } from './layers.config.js';

export function menu() {

  // ===== 時刻スライダ =====
  const tcRange = document.getElementById('timeRange');
  const tcLabel = document.getElementById('timeLabel');
  const tcPlay = document.getElementById('timePlay');
  const tcPrev = document.getElementById('timePrev');
  const jmaSrc = document.getElementById('jmaSource');
  let TIMES = [];
  let tcCurrIdx = 0;
  let tcPlaying = false;
  let tcTimer = null;
  const JMA_NOWC_OPTS = (LAYERS.find(l => l.id === 'jma_nowc')?.options) || {};
  const LIVE_JMA_NOWC_TIMES_URL = JMA_NOWC_OPTS.liveTimesUrl || 'https://www.jma.go.jp/bosai/jmatile/data/nowc/targetTimes_N1.json';
  const LOCAL_TIMES_PATH = JMA_NOWC_OPTS.localTimesPath || 'dat/times.json';

  const tcLabelFmt = (iso) => {
    // 表示用  MM/DD HH:mm
    const d = new Date(iso);
    const mm = String(d.getMonth() + 1).padStart(2,'0');
    const dd = String(d.getDate()).padStart(2,'0');
    const hh = String(d.getHours()).padStart(2,'0');
    const mi = String(d.getMinutes()).padStart(2,'0');
    return `${mm}/${dd} ${hh}:${mi}`;
  };

  // 'YYYYMMDDhhmmss' -> 'YYYY-MM-DDTHH:mm:ssZ'
  const stamp2IsoZ = (stamp) => {
    if (!/^\d{14}$/.test(stamp)) {
      return null;
    }
    const yr = stamp.slice(0, 4);
    const mo = stamp.slice(4, 6);
    const da = stamp.slice(6, 8);
    const hr = stamp.slice(8, 10);
    const mi = stamp.slice(10, 12);
    const sc = stamp.slice(12, 14);
    return `${yr}-${mo}-${da}T${hr}:${mi}:${sc}Z`;
  };

  async function fetchLocalTimes() {
    try {
      const r = await fetch(LOCAL_TIMES_PATH, { cache: 'no-store' });
      const arr = await r.json();
      return (Array.isArray(arr) ? arr : []).filter(Boolean);
    } catch (e) {
      console.warn('[local times]', e);
      return [];
    }
  }

  async function fetchLiveJmaNowcTimes() {
    try {
      const r = await fetch(LIVE_JMA_NOWC_TIMES_URL, { cache: 'no-store' });
      const json = await r.json();
      if (!Array.isArray(json)) {
        return [];
      }
      const out = [];
      for (const it of json) {
        if (!it || typeof it.validtime !== 'string') {
          continue;
        }
        // hrpns が含まれるものだけ採用
        const hasHrpns = Array.isArray(it.elements) && it.elements.includes('hrpns');
        if (!hasHrpns) {
          continue;
        }
        const iso = stamp2IsoZ(it.validtime);
        if (iso) {
          out.push(iso);
        }
      }
      return out;
    } catch (e) {
      console.warn('[live times]', e);
      return [];
    }
  }

  async function buildTimes(mode) {
    // 全ての時刻情報を取得する
    const [loc, live] = await Promise.all([ fetchLocalTimes(), fetchLiveJmaNowcTimes() ]);
    emit('map:layer:raster:jma_nowc:setTimeCatalog', { local: loc, live: live });
    let list;
    if (mode === 'local') {
      list = loc;
    } else if (mode === 'live') {
      list = live;
    } else { // mode === 'all'
      const set = new Set([...loc, ...live]);
      list = Array.from(set);
    }
    // ISO 文字列を昇順ソート
    list.sort((a, b) => new Date(a) - new Date(b));
    return list;
  }

  const setIndex = (i, { emitEvent = true } = {}) => {
    tcCurrIdx = Math.max(0, Math.min(i, TIMES.length - 1));
    tcRange.value = String(tcCurrIdx);
    const iso = TIMES[tcCurrIdx];
    tcLabel.textContent = iso ? tcLabelFmt(iso) : '--';
    if (emitEvent && iso) {
      scheduleEmit(iso);  // ドラッグの負荷を下げる
    }
  };
  // 軽いデバウンス （連続 input を間引く）
  let emitT = null;
  let emitIso = null;
  const scheduleEmit = (iso) => {
    emitIso = iso;
    if (emitT) {
      return;
    }
    emitT = setTimeout(() => {
      emitT = null;
      emit('map:time', { isoString: emitIso });
    }, 120); // 120ms
  };
  // 再生/停止
  const setPlaying = (on) => {
    tcPlaying = on;
    tcPlay.textContent = on ? '⏸' : '▶︎';
    if (tcTimer) {
      clearInterval(tcTimer);
      tcTimer = null;
    }
    if (on) {
      tcTimer = setInterval(() => {
        setIndex((tcCurrIdx + 1) % TIMES.length);
      }, 500);
    }
  };
  // イベント
  tcRange?.addEventListener('input', () => setIndex(parseInt(tcRange.value, 10)));
  tcPlay?.addEventListener('click', () => setPlaying(!tcPlaying));
  tcPrev?.addEventListener('click', () => setIndex((tcCurrIdx - 1 + TIMES.length) % TIMES.length));
  tcRange?.addEventListener('change', () => { /* input で emit 済み */ });
  jmaSrc?.addEventListener('change', async () => {
    const mode = jmaSrc.value; // 'local' | 'live' | 'all'
    emit('map:layer:raster:jma_nowc:setMode', { mode });
    TIMES = await buildTimes(mode);
    tcRange.min = 0;
    tcRange.max = Math.max(0, TIMES.length - 1);
    tcRange.step = 1;
    // 現在の tcCurrIdx が範囲外になったら末尾へ
    setIndex(Math.min(tcCurrIdx, TIMES.length - 1), { emitEvent: true });
  });
  // 初期ロード
  (async () => {
    try {
      const mode = jmaSrc.value || 'all';
      emit('map:layer:raster:jma_nowc:setMode', { mode });
      TIMES = await buildTimes(mode);
      if (!Array.isArray(TIMES) || !TIMES.length) {
        throw new Error('times.json is empty.');
      }
      tcRange.min = 0;
      tcRange.max = TIMES.length - 1;
      tcRange.step = 1;
      const defaultIso = JMA_NOWC_OPTS.dateTime || TIMES[TIMES.length - 1]; // layers.config.js の dateTime or 最新
      const j = Math.max(0, TIMES.indexOf(defaultIso));
      setIndex(j >= 0 ? j : TIMES.length - 1, { emitEvent: false });  // 初期は emit しない
      tcLabel.textContent = TIMES.length ? tcLabelFmt(TIMES[tcCurrIdx]) : '--';
    } catch (e) {
      console.error(e);
      // フォールバック: とりあえず UI を無効化
      tcRange.disabled = true;
      tcPlay.disabled = true;
      tcPrev.disabled = true;
      tcLabel.textContent = 'times.json load error';
    }
  })();

  // ===== トグルボタン =====
  const setBtn = (elm, on) => {
    if (!elm || !elm.classList) {
      return;
    }
    if (on) {
      elm.classList.remove('btn-off');
      elm.classList.add('btn-on');
    } else {
      elm.classList.remove('btn-on');
      elm.classList.add('btn-off');
    }
  };

  const updateBtn = () => {
    setBtn(document.querySelector('#togglePointLayer'), !!state.map.layer.point);
    setBtn(document.querySelector('#toggleTochigiAdminPolygonLayer'), !!state.map.layer.polygon.admin.tochigi);
    setBtn(document.querySelector('#toggleGsiStdImageLayer'), !!state.map.layer.image.gsi.std);
    setBtn(document.querySelector('#toggleGsiPaleImageLayer'), !!state.map.layer.image.gsi.pale);
    setBtn(document.querySelector('#toggleGsiBlankImageLayer'), !!state.map.layer.image.gsi.blank);
    setBtn(document.querySelector('#toggleGsiSeamlessImageLayer'), !!state.map.layer.image.gsi.seamless);
    setBtn(document.querySelector('#toggleJmaNowcImageLayer'), !!state.map.layer.image.jma.nowc);
    setBtn(document.querySelector('#toggleLatLon'), !!state.map.grid.latlon);
    setBtn(document.querySelector('#toggleXY'), !!state.map.grid.xy);
  };

  document.querySelector('#togglePointLayer')?.addEventListener('click', () => {
    state.map.layer.point = !state.map.layer.point;
    updateBtn();
    emit('map:layer:visible', {id: 'sites', on: state.map.layer.point});
  });

  document.querySelector('#toggleTochigiAdminPolygonLayer')?.addEventListener('click', () => {
    state.map.layer.polygon.admin.tochigi = !state.map.layer.polygon.admin.tochigi;
    updateBtn();
    emit('map:layer:visible', {id: 'admin-tochigi-2019', on: state.map.layer.polygon.admin.tochigi});
  });

  document.querySelector('#toggleGsiStdImageLayer')?.addEventListener('click', () => {
    state.map.layer.image.gsi.std = !state.map.layer.image.gsi.std;
    if (state.map.layer.image.gsi.std) {
      state.map.layer.image.gsi.pale = false;
      state.map.layer.image.gsi.blank = false;
      state.map.layer.image.gsi.seamless = false;
    }
    updateBtn();
    emit('map:layer:visible', {id: 'gsi_std', on: state.map.layer.image.gsi.std});
    emit('map:layer:visible', {id: 'gsi_pale', on: state.map.layer.image.gsi.pale});
    emit('map:layer:visible', {id: 'gsi_blank', on: state.map.layer.image.gsi.blank});
    emit('map:layer:visible', {id: 'gsi_seamless', on: state.map.layer.image.gsi.seamless});
  });

  document.querySelector('#toggleGsiPaleImageLayer')?.addEventListener('click', () => {
    state.map.layer.image.gsi.pale = !state.map.layer.image.gsi.pale;
    if (state.map.layer.image.gsi.pale) {
      state.map.layer.image.gsi.std = false;
      state.map.layer.image.gsi.blank = false;
      state.map.layer.image.gsi.seamless = false;
    }
    updateBtn();
    emit('map:layer:visible', {id: 'gsi_std', on: state.map.layer.image.gsi.std});
    emit('map:layer:visible', {id: 'gsi_pale', on: state.map.layer.image.gsi.pale});
    emit('map:layer:visible', {id: 'gsi_blank', on: state.map.layer.image.gsi.blank});
    emit('map:layer:visible', {id: 'gsi_seamless', on: state.map.layer.image.gsi.seamless});
  });

  document.querySelector('#toggleGsiBlankImageLayer')?.addEventListener('click', () => {
    state.map.layer.image.gsi.blank = !state.map.layer.image.gsi.blank;
    if (state.map.layer.image.gsi.blank) {
      state.map.layer.image.gsi.std = false;
      state.map.layer.image.gsi.pale = false;
      state.map.layer.image.gsi.seamless = false;
    }
    updateBtn();
    emit('map:layer:visible', {id: 'gsi_std', on: state.map.layer.image.gsi.std});
    emit('map:layer:visible', {id: 'gsi_pale', on: state.map.layer.image.gsi.pale});
    emit('map:layer:visible', {id: 'gsi_blank', on: state.map.layer.image.gsi.blank});
    emit('map:layer:visible', {id: 'gsi_seamless', on: state.map.layer.image.gsi.seamless});
  });

  document.querySelector('#toggleGsiSeamlessImageLayer')?.addEventListener('click', () => {
    state.map.layer.image.gsi.seamless = !state.map.layer.image.gsi.seamless;
    if (state.map.layer.image.gsi.seamless) {
      state.map.layer.image.gsi.std = false;
      state.map.layer.image.gsi.pale = false;
      state.map.layer.image.gsi.blank = false;
    }
    updateBtn();
    emit('map:layer:visible', {id: 'gsi_std', on: state.map.layer.image.gsi.std});
    emit('map:layer:visible', {id: 'gsi_pale', on: state.map.layer.image.gsi.pale});
    emit('map:layer:visible', {id: 'gsi_blank', on: state.map.layer.image.gsi.blank});
    emit('map:layer:visible', {id: 'gsi_seamless', on: state.map.layer.image.gsi.seamless});
  });

  document.querySelector('#toggleJmaNowcImageLayer')?.addEventListener('click', () => {
    state.map.layer.image.jma.nowc = !state.map.layer.image.jma.nowc;
    updateBtn();
    emit('map:layer:visible', {id: 'jma_nowc', on: state.map.layer.image.jma.nowc});
    // スライダーで選ばれている日時を適用
    if (state.map.layer.image.jma.nowc && TIMES[tcCurrIdx]) {
      emit('map:time', { isoString: TIMES[tcCurrIdx] });
    }
  });

  document.querySelector('#flyToTochigi')?.addEventListener('click', () => {
    emit('map:camera:flyTo:id', 'admin-tochigi-2019');
  });

  document.querySelector('#flyToNasu')?.addEventListener('click', () => {
    emit('map:camera:flyTo:position', {lon: 140.075, lat: 37.075, height: 20000});
  });

  document.querySelector('#resetView')?.addEventListener('click', () => {
    emit('map:camera:flyTo:home', {});
  });

  document.querySelector('#toggleLatLon')?.addEventListener('click', () => {
    state.map.grid.latlon = !state.map.grid.latlon;
    updateBtn();
    emit('map:grid:setLatLon', state.map.grid.latlon);
  });

  document.querySelector('#toggleXY')?.addEventListener('click', () => {
    state.map.grid.xy = !state.map.grid.xy;
    updateBtn();
    emit('map:grid:setXY', state.map.grid.xy);
  });

  updateBtn();
}