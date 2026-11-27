import { api } from '../api.js';
import { html, render } from '../ui.js';
import { ticketsTable } from './shared.js';
import dashboardUser from './dashboardUser.js';

const card = (label, value, href, attention = false) =>
  html`<a class="stat ${attention ? 'attention' : ''}" href="${href}"><span>${label}</span><strong>${value}</strong></a>`;

export default async function dashboard(ctx) {
  const { el, user } = ctx;
  if (user.role === 'solicitante') return dashboardUser(ctx);
  render(el, html`<div class="loading">Cargando…</div>`);
  const [stats, recent] = await Promise.all([api('/stats'), api('/tickets', { query: { pageSize: 6 } })]);
  const staff = user.role !== 'solicitante';
  const by = Object.fromEntries(stats.byStatus.map((s) => [s.name, s.total]));
  const first = user.name.split(' ')[0];

  const cards = staff
    ? [
        card('Sin asignar', stats.unassigned, '#/tickets?technician_id=none&open=1', stats.unassigned > 0),
        user.role === 'lider' ? '' : card('Mis casos abiertos', stats.mine, '#/tickets?technician_id=me&open=1'),
        card('Abiertos', stats.open, '#/tickets?open=1'),
        card('Total de solicitudes', stats.total, '#/tickets')
      ]
    : [
        card('Abiertas', stats.open, '#/tickets?open=1'),
        card('Esperan tu respuesta', by['En espera del usuario'] || 0, '#/tickets?status=En%20espera%20del%20usuario', (by['En espera del usuario'] || 0) > 0),
        card('Resueltas o cerradas', (by.Resuelto || 0) + (by.Cerrado || 0), '#/tickets?status=Resuelto,Cerrado'),
        card('Total', stats.total, '#/tickets')
      ];

  render(el, html`
    <div class="page-title">
      <div><h1>Hola, ${first}</h1><p class="muted">${staff ? 'Resumen de la operación de soporte.' : 'Aquí puedes seguir el estado de tus solicitudes.'}</p></div>
      <a class="primary" href="#/tickets/new" role="button">Nueva solicitud</a>
    </div>
    <div class="cards">${cards}</div>
    <div class="grid2">
      <section class="panel" aria-labelledby="hStatus"><h2 id="hStatus">Solicitudes por estado</h2>
        ${stats.total ? stats.byStatus.map((s) => html`<div class="bar-row"><span>${s.name}</span><progress max="${stats.total}" value="${s.total}" aria-label="${s.name}"></progress><span>${s.total}</span></div>`) : html`<div class="empty">Aún no hay solicitudes.</div>`}
      </section>
      ${staff ? html`<section class="panel" aria-labelledby="hCat"><h2 id="hCat">Categorías con más solicitudes</h2>
        ${stats.byCategory && stats.byCategory.length ? stats.byCategory.map((c) => html`<div class="bar-row"><span>${c.name}</span><progress max="${stats.byCategory[0].total}" value="${c.total}" aria-label="${c.name}"></progress><span>${c.total}</span></div>`) : html`<div class="empty">Sin datos todavía.</div>`}
        ${user.role !== 'tecnico' ? html`<p><a href="#/reports">Ver reportes completos</a></p>` : ''}</section>` : ''}
    </div>
    <section class="panel" aria-labelledby="hRecent"><div class="page-title"><h2 id="hRecent">Solicitudes recientes</h2><a href="#/tickets">Ver todas</a></div>
      ${ticketsTable(recent.items, { showRequester: staff })}</section>`);
}
