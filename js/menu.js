import { emit } from './listener.js';
import { state } from './state.js';
import { LAYERS } from './layers.config.js';

export function menu() {

  // ----------------------
  // ----- 時刻スライダ -----
  // ----------------------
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

  const setDisabled = (el, on) => {
    if (el) {
      el.disabled = !!on;
    }
  };

  const setText = (el, s) => {
    if (el) {
      el.textContent = s;
    }
  };

  const setTimeControlsEnabled = (on) => {
    setDisabled(tcRange, !on);
    setDisabled(tcPlay,  !on);
    setDisabled(tcPrev,  !on);
    setDisabled(jmaSrc,  !on);
    if (!on) {
      // 時刻スライダーの位置は維持する
      setText(tcLabel, '--');
    } else {
      setText(tcLabel, TIMES[tcCurrIdx] ? tcLabelFmt(TIMES[tcCurrIdx]) : '--');
    }
  };

  const isJmaOn = () => !!state.map.layer.image.jma.nowc;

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
    if (tcRange) {
      tcRange.value = String(tcCurrIdx);
    }
    const iso = TIMES[tcCurrIdx];
    setText(tcLabel, iso ? tcLabelFmt(iso) : '--');
    if (emitEvent && iso && isJmaOn()) {
      scheduleEmit(iso);  // ドラッグの負荷を下げる
    }
  };
  // 軽いデバウンス （連続 input を間引く）
  let emitT = null;
  let emitIso = null;
  const scheduleEmit = (iso) => {
    if (!isJmaOn()) {
      return;
    }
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
    setText(tcPlay, on ? '⏸' : '▶︎');
    if (tcTimer) {
      clearInterval(tcTimer);
      tcTimer = null;
    }
    if (on) {
      tcTimer = setInterval(() => {
        setIndex((tcCurrIdx + 1) % TIMES.length);
      }, 600);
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
    if (isJmaOn()) {  // レイヤ ON の時だけ UI を更新して通知
      TIMES = await buildTimes(mode);
      tcRange.min = 0;
      tcRange.max = Math.max(0, TIMES.length - 1);
      tcRange.step = 1;
      // 現在の tcCurrIdx が範囲外になったら末尾へ, レイヤ OFF の時は通知を出さない
      setIndex(Math.min(tcCurrIdx, TIMES.length - 1), { emitEvent: isJmaOn() });
      setTimeControlsEnabled(true);
    }
  });

  // 初期はコントロールを無効化 （レイヤ ON までは時刻取得もしない）
  setTimeControlsEnabled(false);

  // ---------------------
  // ----- トグルボタン -----
  // ---------------------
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
    setBtn(document.querySelector('#toggleSpringWaterPointLayer'), !!state.map.layer.point.spring_water);
    setBtn(document.querySelector('#toggleSitesPointLayer'), !!state.map.layer.point.sites);
    setBtn(document.querySelector('#toggleTochigiStreamsLineLayer'), !!state.map.layer.line.streams.tochigi);
    setBtn(document.querySelector('#toggleNakagawaStreamsLineLayer'), !!state.map.layer.line.streams.nakagawa);
    setBtn(document.querySelector('#toggleTochigiWatershedPolygonLayer'), !!state.map.layer.polygon.watershed.tochigi);
    setBtn(document.querySelector('#toggleNakagawaWatershedPolygonLayer'), !!state.map.layer.polygon.watershed.nakagawa);
    setBtn(document.querySelector('#toggleNakagawaWatershedLineLayer'), !!state.map.layer.line.nakagawa_outline);
    setBtn(document.querySelector('#toggleTochigiAdminPolygonLayer'), !!state.map.layer.polygon.admin.tochigi);
    setBtn(document.querySelector('#toggleSpinup02olfLineLayer'), !!state.map.layer.line.spinup02olf);
    setBtn(document.querySelector('#toggleSpinup02pmLineLayer'), !!state.map.layer.line.spinup02pm);
    setBtn(document.querySelector('#toggleSpinup03olfLineLayer'), !!state.map.layer.line.spinup03olf);
    setBtn(document.querySelector('#toggleSpinup03pmLineLayer'), !!state.map.layer.line.spinup03pm);
    setBtn(document.querySelector('#toggleJmaNowcImageLayer'), !!state.map.layer.image.jma.nowc);
    setBtn(document.querySelector('#toggleLatLon'), !!state.map.grid.latlon);
    setBtn(document.querySelector('#toggleXY'), !!state.map.grid.xy);
  };

  document.querySelector('#toggleSpringWaterPointLayer')?.addEventListener('click', () => {
    state.map.layer.point.spring_water = !state.map.layer.point.spring_water;
    updateBtn();
    emit('map:layer:visible', {id: 'spring_water', on: state.map.layer.point.spring_water});
  });

  document.querySelector('#toggleSitesPointLayer')?.addEventListener('click', () => {
    state.map.layer.point.sites = !state.map.layer.point.sites;
    updateBtn();
    emit('map:layer:visible', {id: 'sites', on: state.map.layer.point.sites});
  });

  document.querySelector('#toggleTochigiStreamsLineLayer')?.addEventListener('click', () => {
    state.map.layer.line.streams.tochigi = !state.map.layer.line.streams.tochigi;
    updateBtn();
    emit('map:layer:visible', {id: 'streams-tochigi', on: state.map.layer.line.streams.tochigi});
  });

  document.querySelector('#toggleNakagawaStreamsLineLayer')?.addEventListener('click', () => {
    state.map.layer.line.streams.nakagawa = !state.map.layer.line.streams.nakagawa;
    updateBtn();
    emit('map:layer:visible', {id: 'streams-nakagawa', on: state.map.layer.line.streams.nakagawa});
  });

  document.querySelector('#toggleTochigiWatershedPolygonLayer')?.addEventListener('click', () => {
    state.map.layer.polygon.watershed.tochigi = !state.map.layer.polygon.watershed.tochigi;
    updateBtn();
    emit('map:layer:visible', {id: 'watershed-tochigi', on: state.map.layer.polygon.watershed.tochigi});
  });

  document.querySelector('#toggleNakagawaWatershedPolygonLayer')?.addEventListener('click', () => {
    state.map.layer.polygon.watershed.nakagawa = !state.map.layer.polygon.watershed.nakagawa;
    updateBtn();
    emit('map:layer:visible', {id: 'watershed-mesh-nakagawa', on: state.map.layer.polygon.watershed.nakagawa});
  });

  document.querySelector('#toggleNakagawaWatershedLineLayer')?.addEventListener('click', () => {
    state.map.layer.line.nakagawa_outline = !state.map.layer.line.nakagawa_outline;
    updateBtn();
    emit('map:layer:visible', {id: 'watershed-outline-nakagawa', on: state.map.layer.line.nakagawa_outline});
  });

  document.querySelector('#toggleTochigiAdminPolygonLayer')?.addEventListener('click', () => {
    state.map.layer.polygon.admin.tochigi = !state.map.layer.polygon.admin.tochigi;
    updateBtn();
    emit('map:layer:visible', {id: 'admin-tochigi-2019', on: state.map.layer.polygon.admin.tochigi});
  });

  document.querySelector('#toggleSpinup02olfLineLayer')?.addEventListener('click', () => {
    state.map.layer.line.spinup02olf = !state.map.layer.line.spinup02olf;
    updateBtn();
    emit('map:layer:visible', {id: 'spinup02olf', on: state.map.layer.line.spinup02olf});
  });

  document.querySelector('#toggleSpinup02pmLineLayer')?.addEventListener('click', () => {
    state.map.layer.line.spinup02pm = !state.map.layer.line.spinup02pm;
    updateBtn();
    emit('map:layer:visible', {id: 'spinup02pm', on: state.map.layer.line.spinup02pm});
  });

  document.querySelector('#toggleSpinup03olfLineLayer')?.addEventListener('click', () => {
    state.map.layer.line.spinup03olf = !state.map.layer.line.spinup03olf;
    updateBtn();
    emit('map:layer:visible', {id: 'spinup03olf', on: state.map.layer.line.spinup03olf});
  });

  document.querySelector('#toggleSpinup03pmLineLayer')?.addEventListener('click', () => {
    state.map.layer.line.spinup03pm = !state.map.layer.line.spinup03pm;
    updateBtn();
    emit('map:layer:visible', {id: 'spinup03pm', on: state.map.layer.line.spinup03pm});
  });

  document.querySelector('#toggleJmaNowcImageLayer')?.addEventListener('click', () => {
    state.map.layer.image.jma.nowc = !state.map.layer.image.jma.nowc;
    updateBtn();
    emit('map:layer:visible', {id: 'jma_nowc', on: state.map.layer.image.jma.nowc});
    if (state.map.layer.image.jma.nowc) {
      // ON の場合は、時刻をロードして UI を有効化し、現在のスライダー位置の日時で表示
      (async () => {
        const mode = jmaSrc.value || 'all';
        emit('map:layer:raster:jma_nowc:setMode', { mode });
        TIMES = await buildTimes(mode);
        if (tcRange) {
          tcRange.min = 0;
          tcRange.max = Math.max(0, TIMES.length - 1);
          tcRange.step = 1;
        }
        if (TIMES.length) {
          // 既存の tcCurrIdx を範囲内にクランプし、その時刻で表示＆通知
          const idx = Math.max(0, Math.min(tcCurrIdx, TIMES.length - 1));
          setIndex(idx, { emitEvent: true });
          setTimeControlsEnabled(true);
        } else {
          // 取得できなかった場合は UI を無効化
          setTimeControlsEnabled(false);
        }
      })();
    } else {
      // OFF の場合は、再生を停止して UI を無効化
      setPlaying(false);
      setTimeControlsEnabled(false);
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
  setTimeControlsEnabled(!!state.map.layer.image.jma.nowc); // 初期状態反映 （OFF　の想定）
}