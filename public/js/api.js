// Comunicación con el servidor y manejo de la sesión del navegador.
const KEY = 'mesa_ayuda_session';

export const session = {
  get() {
    try { return JSON.parse(localStorage.getItem(KEY)); } catch (_) { return null; }
  },
  set(v) { localStorage.setItem(KEY, JSON.stringify(v)); },
  clear() { localStorage.removeItem(KEY); }
};

export class ApiError extends Error {
  constructor(message, status, fields) {
    super(message);
    this.status = status;
    this.fields = fields || {};
  }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

function buildQuery(query) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query || {})) if (v !== undefined && v !== null && v !== '') p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
}

async function request(path, { method = 'GET', body, query } = {}) {
  const s = session.get();
  const headers = {};
  if (s && s.token) headers.Authorization = `Bearer ${s.token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(`/api${path}${buildQuery(query)}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch (_) {
    throw new ApiError('No hay conexión con el servidor. Revisa tu red e inténtalo de nuevo.', 0);
  }
  return res;
}

async function failFrom(res) {
  let data = null;
  try { data = await res.json(); } catch (_) { /* respuesta sin JSON */ }
  const hadSession = !!(session.get() && session.get().token);
  if (res.status === 401 && hadSession) onUnauthorized(data && data.error);
  return new ApiError((data && data.error) || 'Ocurrió un error inesperado.', res.status, data && data.fields);
}

export async function api(path, opts) {
  const res = await request(path, opts);
  if (!res.ok) throw await failFrom(res);
  try { return await res.json(); } catch (_) { return {}; }
}

// Descarga un archivo protegido (adjuntos, CSV) enviando el token.
export async function download(path, fallbackName, query) {
  const res = await request(path, { query });
  if (!res.ok) throw await failFrom(res);
  const cd = res.headers.get('Content-Disposition') || '';
  const star = /filename\*=UTF-8''([^;]+)/i.exec(cd);
  const plain = /filename="?([^";]+)"?/i.exec(cd);
  const name = star ? decodeURIComponent(star[1]) : plain ? plain[1] : fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
