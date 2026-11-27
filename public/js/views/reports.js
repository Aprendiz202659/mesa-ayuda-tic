import { api, download } from '../api.js';
import { html, render, fieldHtml, fmtHours, todayYmd, toast, statusPill, formData } from '../ui.js';

const bars = (rows, total, empty = 'Sin datos en este periodo.') =>
  rows.length
    ? rows.map((r) => html`<div class="bar-row"><span>${r.name}</span><progress max="${total || 1}" value="${r.total}" aria-label="${r.name}"></progress><span>${r.total}</span></div>`)
    : html`<div class="empty">${empty}</div>`;

export default async function reports({ el, query, setQuery }) {
  const from = query.get('from') || todayYmd(-29);
  const to = query.get('to') || todayYmd(0);
  render(el, html`<div class="loading">Calculando reporte…</div>`);
  const r = await api('/reports/summary', { query: { from, to } });
  const t = r.times;

  render(el, html`
    <div class="page-title"><div><h1>Reportes</h1><p class="muted">Solicitudes creadas entre ${r.period.from} y ${r.period.to}.</p></div></div>
    <form id="period" class="panel" novalidate><div class="filters">
      ${fieldHtml({ name: 'from', label: 'Desde', type: 'date', required: true }, r.period.from)}
      ${fieldHtml({ name: 'to', label: 'Hasta', type: 'date', required: true }, r.period.to)}</div>
      <div class="btn-row"><button class="primary" type="submit">Actualizar</button></div></form>

    <div class="cards">
      <div class="stat"><span>Solicitudes en el periodo</span><strong>${r.total}</strong></div>
      <div class="stat"><span>Tiempo medio hasta asignar</span><strong>${fmtHours(t.hoursToAssign.avg)}</strong><span class="small">Mediana ${fmtHours(t.hoursToAssign.median)} · ${t.hoursToAssign.count} casos</span></div>
      <div class="stat"><span>Tiempo medio hasta resolver</span><strong>${fmtHours(t.hoursToResolve.avg)}</strong><span class="small">Mediana ${fmtHours(t.hoursToResolve.median)} · ${t.hoursToResolve.count} casos</span></div>
      <div class="stat"><span>Resolución más larga</span><strong>${fmtHours(t.hoursToResolve.max)}</strong></div>
    </div>

    <div class="grid2">
      <section class="panel" aria-labelledby="rEst"><h2 id="rEst">Por estado</h2>${bars(r.byStatus.map((s) => ({ name: s.name, total: s.total })), r.total)}</section>
      <section class="panel" aria-labelledby="rCat"><h2 id="rCat">Por categoría</h2>${bars(r.byCategory, r.total)}</section>
      <section class="panel" aria-labelledby="rPri"><h2 id="rPri">Por prioridad</h2>${bars(r.byPriority, r.total)}</section>
      <section class="panel" aria-labelledby="rCau"><h2 id="rCau">Causas más frecuentes</h2>${bars(r.topSubcategories, r.total)}</section>
    </div>

    <section class="panel" aria-labelledby="rTec"><h2 id="rTec">Carga por técnico</h2>
      ${r.byTechnician.length ? html`<div class="table-wrap" tabindex="0" role="region" aria-label="Carga por técnico"><table><thead><tr><th>Técnico</th><th class="num">Solicitudes</th><th class="num">Resueltas o cerradas</th></tr></thead>
        <tbody>${r.byTechnician.map((x) => html`<tr><td>${x.name}</td><td class="num">${x.total}</td><td class="num">${x.resolved}</td></tr>`)}</tbody></table></div>` : html`<div class="empty">Sin datos en este periodo.</div>`}
    </section>

    <section class="panel" aria-labelledby="rExp"><h2 id="rExp">Exportar (CSV para Excel)</h2>
      <p class="muted">Se exporta el periodo seleccionado.</p>
      <div class="btn-row">
        <button class="secondary" data-export="tickets" type="button">Detalle de solicitudes</button>
        <button class="secondary" data-export="status" type="button">Resumen por estado</button>
        <button class="secondary" data-export="category" type="button">Resumen por categoría</button>
        <button class="secondary" data-export="times" type="button">Tiempos de atención</button>
      </div></section>`);

  el.querySelector('#period').addEventListener('submit', (e) => { e.preventDefault(); setQuery(formData(e.target)); });
  el.querySelectorAll('[data-export]').forEach((b) =>
    b.addEventListener('click', async () => {
      b.disabled = true;
      try { await download('/reports/export', `reporte-${b.dataset.export}.csv`, { type: b.dataset.export, from: r.period.from, to: r.period.to }); toast('Reporte descargado.'); }
      catch (err) { toast(err.message, 'error'); }
      finally { b.disabled = false; }
    })
  );
}
