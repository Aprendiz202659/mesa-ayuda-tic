import { api } from '../api.js';
import { html, render, fmtDate, formDialog, toast } from '../ui.js';

const FIELDS = [
  { name: 'kind', label: 'Tipo', type: 'select', required: true, options: ['Preventivo', 'Correctivo'] },
  { name: 'equipment', label: 'Equipo', required: true, maxlength: 160 },
  { name: 'inventory_code', label: 'Código de inventario', maxlength: 100 },
  { name: 'department', label: 'Área', maxlength: 120 },
  { name: 'responsible', label: 'Responsable del equipo', maxlength: 120 },
  { name: 'scheduled_date', label: 'Fecha programada', type: 'date' },
  { name: 'next_date', label: 'Próximo mantenimiento', type: 'date' },
  { name: 'description', label: 'Descripción', type: 'textarea', maxlength: 3000 },
  { name: 'diagnosis', label: 'Diagnóstico', type: 'textarea', maxlength: 3000 },
  { name: 'procedure_done', label: 'Procedimiento realizado', type: 'textarea', maxlength: 3000 },
  { name: 'result', label: 'Resultado', type: 'textarea', maxlength: 3000 }
];

export default async function maintenance({ el, user }) {
  async function draw() {
    const rows = await api('/maintenance');
    const canCreate = user.role === 'tecnico' || user.role === 'admin';
    render(el, html`
      <div class="page-title"><div><h1>Mantenimientos</h1><p class="muted">Registro de mantenimientos preventivos y correctivos de equipos.</p></div>
        ${canCreate ? html`<button class="primary" id="newM" type="button">Registrar mantenimiento</button>` : ''}</div>
      <section class="panel" aria-label="Historial de mantenimientos">${rows.length ? html`<div class="table-wrap" tabindex="0" role="region" aria-label="Mantenimientos"><table>
        <thead><tr><th>Tipo</th><th>Equipo</th><th>Código</th><th>Área</th><th>Programado</th><th>Próximo</th><th>Técnico</th><th>Resultado</th></tr></thead>
        <tbody>${rows.map((m) => html`<tr><td>${m.kind}</td><td>${m.equipment}</td><td>${m.inventory_code || '—'}</td><td>${m.department || '—'}</td><td class="nowrap">${fmtDate(m.scheduled_date)}</td><td class="nowrap">${fmtDate(m.next_date)}</td><td>${m.technician || '—'}</td><td class="col-title">${m.result || '—'}</td></tr>`)}</tbody></table></div>`
        : html`<div class="empty">Aún no hay mantenimientos registrados.</div>`}</section>`);
    const btn = el.querySelector('#newM');
    if (btn) btn.addEventListener('click', async () => {
      const r = await formDialog({ title: 'Registrar mantenimiento', fields: FIELDS, submitLabel: 'Registrar', onSubmit: (d) => api('/maintenance', { method: 'POST', body: d }) });
      if (r) { toast(r.message); await draw(); }
    });
  }
  await draw();
}
