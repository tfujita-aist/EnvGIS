const listeners = new Map();

export const on = (event, func) => {
  (listeners.has(event)
    ? listeners.get(event)
    : listeners.set(event, []).get(event)
  ).push(func);
};

export const off = (event, func) => {
  const ary = listeners.get(event) || [];
  const i = ary.indexOf(func);
  if (i >= 0) {
    ary.splice(i, 1);
  }
};

export const emit = (event, payload) => {
  const ary = listeners.get(event) || [];
  ary.forEach(func => {
    try {
      func(payload);
    } catch (e) {
      console.error(e);
    }
  });
};