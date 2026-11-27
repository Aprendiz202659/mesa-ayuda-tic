import { api } from '../api.js';
import { html, render, fieldHtml, formData, fmtDateTime, pager } from '../ui.js';

export default async function adminAudit({ el }) {
  const state = { action: '', from: '', to: '', page: 1 };
  async function draw() {
    const data = await api('/audit', { query: { ...state, pageSize: 30 } });
    render(el, html`
      <div class="page-title"><div><h1>Auditoría</h1><p class="muted">Registro de acciones relevantes: quién, cuándo y qué hizo.</p></div></div>
      <form id="aFilters" class="panel" novalidate role="search" aria-label="Filtrar auditoría"><div class="filters">
        ${fieldHtml({ name: 'action', label: 'Acción', placeholder: 'ej. ticket, user, auth', hint: 'Coincide con parte del nombre.' }, state.action)}
        ${fieldHtml({ name: 'from', label: 'Desde', type: 'date' }, state.from)}
        ${fieldHtml({ name: 'to', label: 'Hasta', type: 'date' }, state.to)}</div>
        <button class="primary" type="submit">Filtrar</button></form>
      <section class="panel" aria-label="Registro">${data.items.length ? html`<div class="table-wrap" tabindex="0" role="region" aria-label="Registro de auditoría"><table>
        <thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Objeto</th><th>Detalle</th><th>IP</th></tr></thead>
        <tbody>${data.items.map((a) => html`<tr><td class="nowrap">${fmtDateTime(a.created_at)}</td><td>${a.user_name || html`<span class="muted">—</span>`}</td><td><code>${a.action}</code></td>
          <td class="nowrap">${a.entity}${a.entity_id ? ` #${a.entity_id}` : ''}</td><td class="col-title small pre">${a.detail || ''}</td><td class="nowrap small">${a.ip}</td></tr>`)}</tbody></table></div>`
        : html`<div class="empty">No hay registros con esos filtros.</div>`}${pager(data)}</section>`);
    el.querySelector('#aFilters').addEventListener('submit', (e) => { e.preventDefault(); Object.assign(state, formData(e.target), { page: 1 }); draw(); });
    el.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => { if (!b.disabled) { state.page = Number(b.dataset.page); draw(); } }));
  }
  await draw();
}
