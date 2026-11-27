// Panel del solicitante: bienvenida, indicadores, solicitudes recientes, avance de la última y ayuda.
import { api } from '../api.js';
import { html, render, icon, fmtShort, fmtHours, statusPill, priorityPill } from '../ui.js';
import { getConfig } from './shared.js';

const IN_PROGRESS = ['Asignado', 'En proceso', 'En espera del usuario', 'Reabierto'];
// Avance del flujo (de 5 pasos) para el anillo de "Estado de mi última solicitud".
const STEP = { Nuevo: 1, Asignado: 2, 'En proceso': 3, 'En espera del usuario': 3, Reabierto: 3, Resuelto: 4, Cerrado: 5 };
const RADIUS = 52;
const CIRC = 2 * Math.PI * RADIUS;

function statusMessage(t) {
  const who = t.technician || 'el equipo de soporte técnico';
  switch (t.status) {
    case 'Nuevo': return 'Recibimos tu solicitud. En breve se asignará a un técnico.';
    case 'Asignado': return `Fue asignada a ${who}. Pronto comenzará la atención.`;
    case 'En proceso': return `Tu solicitud está siendo atendida por ${who}.`;
    case 'En espera del usuario': return 'Necesitamos información tuya para continuar. Respóndenos en el detalle del caso.';
    case 'Resuelto': return 'El equipo TIC la marcó como resuelta. Confirma que todo funciona o reábrela si el problema continúa.';
    case 'Cerrado': return 'La solicitud está cerrada. Si el problema vuelve, puedes reabrirla desde el detalle.';
    case 'Reabierto': return 'Reabriste esta solicitud. El equipo TIC la revisará de nuevo.';
    default: return '';
  }
}

function kpi({ cls, iconName, label, value, footer }) {
  return html`<div class="kpi ${cls}"><span class="kpi-icon">${icon(iconName, { size: 30 })}</span>
    <div class="kpi-body"><span class="kpi-label">${label}</span><strong class="kpi-value">${value}</strong>${footer}</div></div>`;
}
const link = (href, text) => html`<a class="kpi-link" href="${href}">${text} ${icon('arrow', { size: 16 })}</a>`;

function trendLine(res) {
  if (!res.count) return html`<span class="trend neutral">Aún sin casos resueltos</span>`;
  if (res.trendPct === null) return html`<span class="trend neutral">Sin datos del periodo anterior</span>`;
  if (res.trendPct === 0) return html`<span class="trend neutral">Igual que en los 30 días previos</span>`;
  const faster = res.trendPct < 0;
  return html`<span class="trend ${faster ? 'good' : 'bad'}"><span aria-hidden="true">${faster ? '↓' : '↑'}</span> ${Math.abs(res.trendPct)} % <span class="sr-only">${faster ? 'más rápido' : 'más lento'}</span> vs. 30 días previos</span>`;
}

export default async function dashboardUser({ el, user }) {
  render(el, html`<div class="loading" role="status">Cargando tu panel…</div>`);
  const [stats, recent, cfg] = await Promise.all([api('/stats'), api('/tickets', { query: { pageSize: 5 } }), getConfig()]);
  const by = Object.fromEntries(stats.byStatus.map((s) => [s.name, s.total]));
  const inProgress = IN_PROGRESS.reduce((n, s) => n + (by[s] || 0), 0);
  const resolved = (by.Resuelto || 0) + (by.Cerrado || 0);
  const waiting = by['En espera del usuario'] || 0;
  const res = stats.resolution || { count: 0, avgHours: null, trendPct: null };
  const last = recent.items[0];

  const step = last ? STEP[last.status] || 1 : 0;
  const ringClass = last && (last.status === 'Resuelto' || last.status === 'Cerrado') ? 'ok' : last && last.status === 'Reabierto' ? 'warn' : '';
  const done = last && (last.status === 'Resuelto' || last.status === 'Cerrado');

  render(el, html`
    <section class="welcome" aria-labelledby="hWelcome">
      <span class="welcome-icon">${icon('headset', { size: 48 })}</span><span class="welcome-rule" aria-hidden="true"></span>
      <div class="welcome-text"><h1 id="hWelcome">¡Hola, ${user.name}!</h1>
        <p class="sub">Mesa de ayuda de Seguridad Nacional</p>
        <p>Aquí puedes registrar una solicitud, consultar el estado y hacer seguimiento a tus casos.</p></div>
      <a class="btn-cta" href="#/tickets/new">${icon('plus', { size: 22 })}Nueva solicitud ${icon('arrow', { size: 22 })}</a>
    </section>

    ${waiting ? html`<div class="alert-strip" role="status">${icon('alert', { size: 22 })}<span>${waiting === 1 ? 'Tienes 1 solicitud esperando tu respuesta.' : `Tienes ${waiting} solicitudes esperando tu respuesta.`}</span>
      <a href="#/tickets?status=En%20espera%20del%20usuario">Responder ahora</a></div>` : ''}

    <section class="kpis" aria-label="Resumen de tus solicitudes">
      ${kpi({ cls: 'blue', iconName: 'ticket', label: 'Mis solicitudes', value: stats.total, footer: link('#/tickets', 'Ver todas') })}
      ${kpi({ cls: 'orange', iconName: 'clock', label: 'En proceso', value: inProgress, footer: link(`#/tickets?status=${encodeURIComponent(IN_PROGRESS.join(','))}`, 'Ver detalles') })}
      ${kpi({ cls: 'green', iconName: 'check', label: 'Resueltas', value: resolved, footer: link('#/tickets?status=Resuelto,Cerrado', 'Ver historial') })}
      ${kpi({ cls: 'purple', iconName: 'calendar', label: 'Tiempo promedio', value: res.avgHours === null ? '—' : fmtHours(res.avgHours), footer: trendLine(res) })}
    </section>

    <section class="card" aria-labelledby="hRecent">
      <div class="card-head"><h2 id="hRecent">${icon('list', { size: 24 })}Mis solicitudes recientes</h2>
        <a class="btn-outline" href="#/tickets">Ver todas mis solicitudes ${icon('arrow', { size: 16 })}</a></div>
      ${recent.items.length ? html`<div class="table-scroll" tabindex="0" role="region" aria-label="Tus solicitudes recientes"><table class="rtable"><caption class="sr-only">Tus 5 solicitudes más recientes</caption>
        <thead><tr><th scope="col">Caso</th><th scope="col">Fecha</th><th scope="col">Categoría</th><th scope="col">Asunto</th><th scope="col">Estado</th><th scope="col">Prioridad</th><th scope="col">Acciones</th></tr></thead>
        <tbody>${recent.items.map((t) => html`<tr>
          <td class="code" data-label="Caso"><a href="#/tickets/${t.id}">${t.code}</a></td>
          <td data-label="Fecha" class="nowrap">${fmtShort(t.created_at)}</td>
          <td data-label="Categoría">${t.category}</td>
          <td data-label="Asunto" class="subject" title="${t.title}">${t.title}</td>
          <td data-label="Estado">${statusPill(t.status)}</td>
          <td data-label="Prioridad">${priorityPill(t.priority, t.priority_level)}</td>
          <td data-label="Acciones"><a class="btn-see" href="#/tickets/${t.id}">${icon('eye', { size: 18 })}Ver<span class="sr-only"> ${t.code}</span></a></td></tr>`)}</tbody></table></div>`
        : html`<div class="empty-art">${icon('ticket', { size: 54 })}<strong>Aún no tienes solicitudes</strong><span>Cuando necesites ayuda con tecnología, regístrala aquí y te mantendremos informado.</span>
            <a class="btn-solid" href="#/tickets/new">Crear mi primera solicitud</a></div>`}
    </section>

    <div class="bottom">
      <section class="card" aria-labelledby="hLast">
        <div class="card-head"><h2 id="hLast">${icon('list', { size: 24 })}Estado de mi última solicitud</h2></div>
        ${last ? html`<div class="last-ticket">
          <div class="ring" role="img" aria-label="Avance: paso ${step} de 5 (${last.status})">
            <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false"><circle class="ring-bg" cx="60" cy="60" r="${RADIUS}"/>
              <circle class="ring-fg ${ringClass}" cx="60" cy="60" r="${RADIUS}" stroke-dasharray="${(CIRC * step) / 5} ${CIRC}" transform="rotate(-90 60 60)"/></svg>
            <span class="ring-center ${done ? '' : 'step'}">${done ? icon('check', { size: 54 }) : `${step}/5`}</span></div>
          <div class="last-info"><span class="code">${last.code}</span>${statusPill(last.status)}<span class="muted small">Actualizado: ${fmtShort(last.updated_at)}</span></div>
          <div class="last-text"><p>${statusMessage(last)}</p><a class="btn-solid" href="#/tickets/${last.id}">Ver detalle ${icon('arrow', { size: 18 })}</a></div></div>`
          : html`<div class="empty-art">${icon('clock', { size: 44 })}<span>Cuando registres una solicitud, aquí verás su avance.</span></div>`}
      </section>

      <section class="card help" aria-labelledby="hHelp">
        <span class="help-art" aria-hidden="true">${icon('headset', { size: 210 })}</span>
        <h2 id="hHelp">${icon('headset', { size: 28 })}¿Necesitas ayuda?</h2>
        <p class="muted">${cfg.supportPhone || cfg.supportEmail ? 'Comunícate con soporte TIC' : 'Registra una solicitud y el equipo TIC te responderá.'}</p>
        ${cfg.supportPhone ? html`<div class="help-line">${icon('phone', { size: 24 })}<span>${cfg.supportPhone}</span></div>` : ''}
        ${cfg.supportEmail ? html`<div class="help-line">${icon('mail', { size: 24 })}<a href="mailto:${cfg.supportEmail}">${cfg.supportEmail}</a></div>` : ''}
        <p><a class="btn-outline" href="#/help">Ver guía de ayuda ${icon('arrow', { size: 16 })}</a></p>
      </section>
    </div>`);
}
