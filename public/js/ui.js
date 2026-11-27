// Utilidades de interfaz: plantillas seguras, formateo, etiquetas, formularios y diálogos.
import { ApiError } from './api.js';

/* ---------- Plantillas con escape automático (previene XSS) ---------- */
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
export const raw = (s) => ({ __raw: String(s) });
const toStr = (v) =>
  v === null || v === undefined || v === false
    ? ''
    : Array.isArray(v)
      ? v.map(toStr).join('')
      : typeof v === 'object' && '__raw' in v
        ? v.__raw
        : esc(v);
// html`...` escapa todo valor interpolado, salvo el que venga de otro html`...` o de raw().
export function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => {
    out += s;
    if (i < vals.length) out += toStr(vals[i]);
  });
  return raw(out);
}
export const render = (el, tpl) => { el.innerHTML = tpl.__raw; };

/* ---------- Fechas y números ---------- */
export function parseDate(v) {
  if (!v) return null;
  if (v instanceof Date) return v;
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(`${s}T00:00:00`); // fecha sin hora: local, sin desfase
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s.replace(' ', 'T')}Z`); // el servidor entrega UTC
  return Number.isNaN(d.getTime()) ? null : d;
}
export const fmtDate = (v) => {
  const d = parseDate(v);
  return d ? d.toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
};
export const fmtDateTime = (v) => {
  const d = parseDate(v);
  return d ? d.toLocaleString('es-CO', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
};
export function fmtHours(h) {
  if (h === null || h === undefined) return '—';
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (h < 48) return `${String(h).replace('.', ',')} h`;
  return `${String(Math.round((h / 24) * 10) / 10).replace('.', ',')} días`;
}
export const todayYmd = (offsetDays = 0) => {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const fmtSize = (b) => (b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 1024)} KB` : `${(b / 1048576).toFixed(1).replace('.', ',')} MB`);

/* ---------- Etiquetas (símbolo + texto: no dependen solo del color) ---------- */
const STATUS_META = {
  Nuevo: ['✦', 'nuevo'], Asignado: ['➜', 'asignado'], 'En proceso': ['⟳', 'proceso'],
  'En espera del usuario': ['⏸', 'espera'], Resuelto: ['✔', 'resuelto'], Cerrado: ['■', 'cerrado'], Reabierto: ['↺', 'reabierto']
};
export const statusPill = (s) => {
  const [icon, cls] = STATUS_META[s] || ['•', 'nuevo'];
  return html`<span class="pill st-${cls}"><span aria-hidden="true">${icon}</span>${s}</span>`;
};
const PRIO_ICON = ['▽', '◇', '△', '⚠'];
export const priorityPill = (name, level) => {
  const l = Math.min(4, Math.max(1, Number(level) || 1));
  return html`<span class="pill pr-${l}"><span aria-hidden="true">${PRIO_ICON[l - 1]}</span>${name}</span>`;
};
export const ROLE_LABEL = { solicitante: 'Solicitante', tecnico: 'Técnico de soporte', admin: 'Administrador', lider: 'Líder de TIC' };
export const roleLabel = (r) => ROLE_LABEL[r] || r;
export const STATUSES = ['Nuevo', 'Asignado', 'En proceso', 'En espera del usuario', 'Resuelto', 'Cerrado', 'Reabierto'];

/* ---------- Avisos ---------- */
export function toast(message, type = 'ok') {
  const box = document.getElementById('toasts');
  if (!box) return;
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.setAttribute('role', type === 'error' ? 'alert' : 'status');
  t.textContent = message;
  box.appendChild(t);
  setTimeout(() => t.remove(), type === 'error' ? 8000 : 4500);
}

/* ---------- Campos de formulario ---------- */
// spec: { name, label, type, required, options, hint, placeholder, rows, maxlength, autocomplete, full, disabled, nocaps }
export function fieldHtml(f, value = '') {
  const id = f.id || `f_${f.name}`;
  const v = value ?? '';
  const req = f.required ? raw(' required aria-required="true"') : '';
  const common = html`id="${id}" name="${f.name}"${req}${f.disabled ? raw(' disabled') : ''}${f.autocomplete ? raw(` autocomplete="${esc(f.autocomplete)}"`) : ''}${f.maxlength ? raw(` maxlength="${Number(f.maxlength)}"`) : ''}${f.nocaps ? raw(' autocapitalize="none" autocorrect="off" spellcheck="false"') : ''}${f.hint ? raw(` aria-describedby="${id}_hint"`) : ''}`;
  const err = html`<small class="field-error" data-error-for="${f.name}" role="alert"></small>`;
  const hint = f.hint ? html`<small class="hint" id="${id}_hint">${f.hint}</small>` : '';
  if (f.type === 'checkbox') {
    return html`<div class="field ${f.full ? 'full' : ''}"><label class="check-label" for="${id}"><input type="checkbox" id="${id}" name="${f.name}"${v ? raw(' checked') : ''}>${f.label}</label>${hint}${err}</div>`;
  }
  let control;
  if (f.type === 'select') {
    const opts = (f.options || []).map((o) => (typeof o === 'object' ? o : { value: o, label: o }));
    control = html`<select ${common}>${f.placeholder !== undefined ? html`<option value="">${f.placeholder}</option>` : ''}${opts.map((o) => html`<option value="${o.value}"${String(o.value) === String(v) ? raw(' selected') : ''}>${o.label}</option>`)}</select>`;
  } else if (f.type === 'textarea') {
    control = html`<textarea ${common} rows="${f.rows || 4}"${f.placeholder ? raw(` placeholder="${esc(f.placeholder)}"`) : ''}>${v}</textarea>`;
  } else {
    control = html`<input type="${f.type || 'text'}" ${common} value="${v}"${f.placeholder ? raw(` placeholder="${esc(f.placeholder)}"`) : ''}>`;
  }
  const star = f.required ? html` <span class="req" aria-hidden="true">*</span>` : '';
  return html`<div class="field ${f.full ? 'full' : ''}"><label for="${id}">${f.label}${star}</label>${control}${hint}${err}</div>`;
}

export function formData(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled || el.type === 'file' || el.type === 'submit' || el.type === 'button') continue;
    out[el.name] = el.type === 'checkbox' ? el.checked : el.value;
  }
  return out;
}

export function clearFieldErrors(root) {
  root.querySelectorAll('[data-error-for]').forEach((e) => { e.textContent = ''; });
  root.querySelectorAll('[aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid'));
  const g = root.querySelector('.form-error');
  if (g) { g.hidden = true; g.textContent = ''; }
}

// Muestra el error general y los de cada campo; enfoca el primer campo con problema.
export function showFormError(root, err) {
  clearFieldErrors(root);
  const g = root.querySelector('.form-error');
  if (g) { g.hidden = false; g.textContent = err.message; }
  let first = null;
  for (const [name, msg] of Object.entries(err.fields || {})) {
    const slot = root.querySelector(`[data-error-for="${CSS.escape(name)}"]`);
    const input = root.querySelector(`[name="${CSS.escape(name)}"]`);
    if (slot) slot.textContent = msg;
    if (input) { input.setAttribute('aria-invalid', 'true'); first = first || input; }
  }
  if (first) first.focus();
  else if (g) g.scrollIntoView({ block: 'nearest' });
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(new ApiError('No se pudo leer el archivo seleccionado.', 0));
    r.readAsDataURL(file);
  });
}

/* ---------- Diálogos ---------- */
// Abre un formulario modal. onSubmit(datos) debe lanzar ApiError para mostrar errores sin cerrar.
// Resuelve con el resultado de onSubmit, o null si el usuario cancela.
export function formDialog({ title, intro, fields = [], values = {}, submitLabel = 'Guardar', danger = false, onSubmit }) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.setAttribute('aria-labelledby', 'dlgTitle');
    render(dlg, html`<form class="dialog-form" novalidate>
      <h2 id="dlgTitle">${title}</h2>
      ${intro ? html`<p class="muted">${intro}</p>` : ''}
      <div class="form-error" role="alert" hidden></div>
      ${fields.map((f) => fieldHtml(f, values[f.name]))}
      <div class="dialog-actions">
        <button type="button" class="secondary" data-cancel>Cancelar</button>
        <button type="submit" class="${danger ? 'danger-btn' : 'primary'}">${submitLabel}</button>
      </div></form>`);
    document.body.appendChild(dlg);
    const form = dlg.querySelector('form');
    const done = (v) => { dlg.close(); dlg.remove(); resolve(v); };
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    dlg.querySelector('[data-cancel]').addEventListener('click', () => done(null));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('[type="submit"]');
      btn.disabled = true;
      clearFieldErrors(form);
      try {
        done(await onSubmit(formData(form)));
      } catch (err) {
        if (err instanceof ApiError) showFormError(form, err);
        else { console.error(err); showFormError(form, new ApiError('Ocurrió un error inesperado.', 0)); }
        btn.disabled = false;
      }
    });
    dlg.showModal();
    const first = form.querySelector('input:not([type=checkbox]),select,textarea');
    if (first) first.focus();
  });
}

export const confirmDialog = (title, intro, submitLabel = 'Confirmar', danger = false) =>
  formDialog({ title, intro, submitLabel, danger, onSubmit: async () => true });

/* ---------- Paginación ---------- */
export function pager({ page, pageSize, total }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(total, page * pageSize);
  return html`<nav class="pager" aria-label="Paginación">
    <span class="muted">${total ? `Mostrando ${from}–${to} de ${total}` : 'Sin resultados'}</span>
    <span class="btn-row">
      <button class="secondary" data-page="${page - 1}"${page <= 1 ? raw(' disabled') : ''}>Anterior</button>
      <span aria-current="page">Página ${page} de ${pages}</span>
      <button class="secondary" data-page="${page + 1}"${page >= pages ? raw(' disabled') : ''}>Siguiente</button>
    </span></nav>`;
}

/* ---------- Iconos (SVG en línea, estilo de trazo; sin dependencias externas) ---------- */
const ICONS = {
  wifi: '<path d="M2 8.5a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0"/><path d="M12 19h.01"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  apps: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  clip: '<path d="m21 11-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7"/>',
  send: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>',
  back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  list: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  chart: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.2a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2 1-1.2 1.8"/><path d="M12 17h.01"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 21a2 2 0 0 0 4 0"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 7 8.5 6 8.5-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  headset: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="2.5" y="13" width="4.5" height="6.5" rx="2"/><rect x="17" y="13" width="4.5" height="6.5" rx="2"/><path d="M19.5 19.5c0 1.8-2 2.8-5 2.8"/>',
  ticket: '<path d="M3 9a2 2 0 0 0 0 6v3a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-3a2 2 0 0 0 0-6V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1z"/><path d="M14 5v2M14 11v2M14 17v2"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  tools: '<path d="M14.7 6.3a4 4 0 0 0-5 5L3 18l3 3 6.7-6.7a4 4 0 0 0 5-5l-2.6 2.6-2.4-.6-.6-2.4z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-5.5 6.5-5.5s6.5 1.9 6.5 5.5"/><path d="M16 4.7a3.5 3.5 0 0 1 0 6.6M18 14.8c2.2.6 3.5 2.2 3.5 5.2"/>',
  tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="8" cy="8" r="1.3"/>',
  shield: '<path d="M12 3 4 6v6c0 4.5 3.2 8 8 9 4.8-1 8-4.5 8-9V6z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
  logout: '<path d="M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5M16 8l4 4-4 4M20 12H9"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>'
};
export function icon(name, { size = 20, cls = '' } = {}) {
  return raw(`<svg class="icon ${esc(cls)}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name] || ''}</svg>`);
}
export const initials = (name) =>
  String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
export const fmtShort = (v) => {
  const d = parseDate(v);
  if (!d) return '—';
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
