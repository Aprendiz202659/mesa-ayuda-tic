'use strict';
// Limitador en memoria (suficiente para una sola instancia). Se reinicia al reiniciar el servidor.
function createLimiter({ windowMs, max }) {
  const hits = new Map();
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k, e] of hits) if (e.reset <= now) hits.delete(k);
  }, Math.min(windowMs, 60000));
  if (timer.unref) timer.unref();
  const entry = (key) => {
    const now = Date.now();
    let e = hits.get(key);
    if (!e || e.reset <= now) {
      e = { count: 0, reset: now + windowMs };
      hits.set(key, e);
    }
    return e;
  };
  return {
    hit: (key) => {
      entry(key).count += 1;
    },
    blocked: (key) => entry(key).count >= max,
    retryAfterSeconds: (key) => Math.max(1, Math.ceil((entry(key).reset - Date.now()) / 1000)),
    reset: (key) => hits.delete(key)
  };
}
module.exports = { createLimiter };
