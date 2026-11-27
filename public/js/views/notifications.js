import { api } from '../api.js';
import { html, render, fmtDateTime, toast } from '../ui.js';

export default async function notifications({ el, refreshBadge }) {
  async function draw() {
    const items = await api('/notifications');
    const unread = items.filter((n) => !n.is_read).length;
    render(el, html`
      <div class="page-title"><div><h1>Notificaciones</h1><p class="muted">${unread ? `${unread} sin leer` : 'Estás al día'}</p></div>
        ${unread ? html`<button class="secondary" id="readAll" type="button">Marcar todas como leídas</button>` : ''}</div>
      <section class="panel" aria-label="Lista de notificaciones">${items.length
        ? items.map((n) => html`<a class="notification ${n.is_read ? '' : 'unread'}" href="#/tickets/${n.ticket_id}" data-id="${n.id}" data-unread="${n.is_read ? 0 : 1}">
            ${n.is_read ? '' : html`<span class="tag">Nueva</span> `}${n.message}<br><span class="muted small">${n.ticket_code} · ${fmtDateTime(n.created_at)}</span></a>`)
        : html`<div class="empty">No tienes notificaciones.</div>`}</section>`);
    const all = el.querySelector('#readAll');
    if (all) all.addEventListener('click', async () => {
      try { await api('/notifications/read-all', { method: 'POST' }); toast('Notificaciones marcadas como leídas.'); refreshBadge(); await draw(); }
      catch (e) { toast(e.message, 'error'); }
    });
    // Al abrir una notificación se marca como leída; la navegación no espera a la respuesta.
    el.querySelectorAll('a.notification[data-unread="1"]').forEach((a) =>
      a.addEventListener('click', () => { api(`/notifications/${a.dataset.id}/read`, { method: 'PATCH' }).then(refreshBadge).catch(() => {}); })
    );
  }
  await draw();
}
