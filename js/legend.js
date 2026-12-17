import { on } from './listener.js';
import { LAYERS } from './layers.config.js';

export function initLegend({ container }) {
  if (!container) {
    return;
  }
  const byId = new Map(LAYERS.map(l => [l.id, l]));
  const visible = new Set();
  // 初期状態は visible: true のみを拾う
  for (const l of LAYERS) {
    if (l?.options?.visible) {
      visible.add(l.id);
    }
  }
  render();
  // 可視切替イベント
  on('map:layer:visible', ({ id, on }) => {
    if (on) {
      visible.add(id);
    } else {
      visible.delete(id);
    }
    render();
  });
  function render() {
    const items = [...visible].map(id => byId.get(id)).filter(Boolean).map(layerToLegendCards).flat();
    container.innerHTML = '';
    if (!items.length) {
      container.style.display = 'none'; // 何も無ければパネル自体を隠す
      return;
    }
    container.style.display = ''; // 1件以上あるときはパネルを表示
    const title = document.createElement('div');
    title.className = 'lg-title';
    title.textContent = '凡例';
    container.appendChild(title);
    for (const it of items) {
      const card = document.createElement('div');
      card.className = 'lg-card';
      if (it.type === 'image') {
        card.classList.add('is-image');
        // ラベル (あれば)
        if (it.label) {
          const lb = document.createElement('div');
          lb.className = 'lg-label';
          lb.textContent = it.label;
          card.appendChild(lb);
        }
        const img = document.createElement('img');
        img.className = 'lg-image';
        img.src = it.src;
        img.alt = it.label || 'legend';
        card.appendChild(img);
      } else if (it.type === 'line') {
        const sw = document.createElement('span');
        sw.className = 'swatch line';
        sw.style.background = it.color || '#fff';
        sw.style.height = Math.max(2, it.width || 2) + 'px';
        card.appendChild(sw);
        const lb = document.createElement('span');
        lb.className = 'lg-label';
        lb.textContent = it.label || '';
        card.appendChild(lb);
      } else if (it.type === 'point') {
        const sw = document.createElement('span');
        sw.className = 'swatch point';
        sw.style.background = it.color || '#fff';
        sw.style.borderColor = it.outline || '#fff';
        sw.style.width = sw.style.height = Math.max(6, it.size || 10) + 'px';
        card.appendChild(sw);
        const lb = document.createElement('span');
        lb.className = 'lg-label';
        lb.textContent = it.label || '';
        card.appendChild(lb);
      } else if (it.type === 'html') {
        const span = document.createElement('span');
        span.className = 'lg-label';
        span.innerHTML = it.html;
        card.appendChild(span);
      }
      container.appendChild(card);
    }
  }
  // LAYERS.legend → カード配列
  function layerToLegendCards(layer) {
    const lg = layer?.options?.legend;
    if (!lg) {
      return []; // 何も表示しない
    }
    if (Array.isArray(lg.items)) {
      return lg.items;
    }
    return [];
  }
}