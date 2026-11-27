import { api } from '../api.js';
import { html, render, fieldHtml, STATUSES, pager } from '../ui.js';
import { ticketsTable, getCatalog } from './shared.js';

const SEGMENTS = [
  { label: 'Todas', params: {} },
  { label: 'Abiertas', params: { open: '1' } },
  { label: 'Sin asignar', params: { technician_id: 'none', open: '1' }, staff: true },
  { label: 'Mis casos', params: { technician_id: 'me', open: '1' }, tecnico: true }
];
const KEYS = ['q', 'status', 'category_id', 'priority_id', 'technician_id', 'requester', 'from', 'to', 'sort', 'dir', 'open', 'page'];

export default async function ticketList({ el, user, query, setQuery }) {
  const staff = user.role !== 'solicitante';
  const q = Object.fromEntries(KEYS.map((k) => [k, query.get(k) || '']));
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  render(el, html`<div class="loading">Cargando…</div>`);
  const [catalog, staffList, data] = await Promise.all([
    getCatalog(),
    staff ? api('/staff') : Promise.resolve([]),
    api('/tickets', { query: { ...q, page, pageSize: 20 } })
  ]);

  const active = (seg) => {
    const keys = ['technician_id', 'open'];
    return keys.every((k) => (seg.params[k] || '') === q[k]) && !q.status && !q.q;
  };
  const segs = SEGMENTS.filter((s) => (!s.staff || staff) && (!s.tecnico || user.role === 'tecnico'));
  const href = (params) => `#/tickets${Object.keys(params).length ? '?' + new URLSearchParams(params) : ''}`;

  render(el, html`
    <div class="page-title"><div><h1>${staff ? 'Solicitudes' : 'Mis solicitudes'}</h1><p class="muted">${data.total} resultado(s)</p></div>
      <a class="primary" href="#/tickets/new" role="button">Nueva solicitud</a></div>
    <div class="segmented" role="navigation" aria-label="Vistas rápidas">${segs.map((s) => html`<a href="${href(s.params)}"${active(s) ? html` aria-current="true"` : ''}>${s.label}</a>`)}</div>
    <form id="filters" class="panel" novalidate role="search" aria-label="Filtros">
      <div class="filters">
        ${fieldHtml({ name: 'q', label: 'Buscar', type: 'search', placeholder: 'Código o palabras clave', hint: 'Ej.: TIC-000012, impresora' }, q.q)}
        ${fieldHtml({ name: 'status', label: 'Estado', type: 'select', placeholder: 'Todos', options: STATUSES }, q.status)}
        ${fieldHtml({ name: 'category_id', label: 'Categoría', type: 'select', placeholder: 'Todas', options: catalog.categories.map((c) => ({ value: c.id, label: c.name })) }, q.category_id)}
        ${fieldHtml({ name: 'priority_id', label: 'Prioridad', type: 'select', placeholder: 'Todas', options: catalog.priorities.map((p) => ({ value: p.id, label: p.name })) }, q.priority_id)}
        ${staff ? fieldHtml({ name: 'technician_id', label: 'Técnico', type: 'select', placeholder: 'Todos', options: [{ value: 'none', label: 'Sin asignar' }, { value: 'me', label: 'Mis casos' }, ...staffList.map((s) => ({ value: s.id, label: s.name }))] }, q.technician_id) : ''}
        ${staff ? fieldHtml({ name: 'requester', label: 'Solicitante', placeholder: 'Nombre o correo' }, q.requester) : ''}
        ${fieldHtml({ name: 'from', label: 'Creada desde', type: 'date' }, q.from)}
        ${fieldHtml({ name: 'to', label: 'Creada hasta', type: 'date' }, q.to)}
        ${fieldHtml({ name: 'sort', label: 'Ordenar por', type: 'select', options: [{ value: '', label: 'Más recientes' }, { value: 'updated', label: 'Última actualización' }, { value: 'priority', label: 'Prioridad' }, { value: 'status', label: 'Estado' }] }, q.sort)}
      </div>
      <div class="btn-row"><button class="primary" type="submit">Aplicar filtros</button><a class="secondary" role="button" href="#/tickets">Limpiar</a></div>
    </form>
    <section class="panel" aria-label="Resultados">${ticketsTable(data.items, { showRequester: staff })}${pager({ page: data.page, pageSize: data.pageSize, total: data.total })}</section>`);

  el.querySelector('#filters').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const next = {};
    for (const k of ['q', 'status', 'category_id', 'priority_id', 'technician_id', 'requester', 'from', 'to', 'sort']) if (f[k] && f[k].value) next[k] = f[k].value.trim();
    if (q.open && !next.status) next.open = q.open; // la vista rápida se conserva, salvo que se elija un estado concreto
    setQuery(next);
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-page]');
    if (b && !b.disabled) setQuery({ ...Object.fromEntries(KEYS.filter((k) => q[k] && k !== 'page').map((k) => [k, q[k]])), page: b.dataset.page });
  });
}
