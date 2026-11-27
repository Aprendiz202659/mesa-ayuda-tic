import { api, download, ApiError } from '../api.js';
import {
  html, render, raw, fieldHtml, formData, clearFieldErrors, showFormError, toast, formDialog, confirmDialog,
  statusPill, priorityPill, fmtDateTime, fmtSize, roleLabel
} from '../ui.js';
import { getCatalog, getConfig, uploadFiles } from './shared.js';

const MANAGE_STATUSES = ['Asignado', 'En proceso', 'En espera del usuario', 'Resuelto', 'Cerrado'];

function eventLine(e) {
  switch (e.type) {
    case 'creado': return html`Solicitud creada <span class="muted">(prioridad ${e.to_value})</span>`;
    case 'estado': return html`Estado: ${e.from_value} → <strong>${e.to_value}</strong>`;
    case 'asignacion': return e.from_value ? html`Reasignado de ${e.from_value} a <strong>${e.to_value}</strong>` : html`Asignado a <strong>${e.to_value}</strong>`;
    case 'prioridad': return html`Prioridad: ${e.from_value} → <strong>${e.to_value}</strong>`;
    case 'solucion': return html`Solución registrada`;
    case 'comentario': return e.is_internal ? html`Nota interna <span class="tag">Solo equipo TIC</span>` : html`Comentario`;
    case 'reapertura': return html`Ticket reabierto (${e.from_value} → ${e.to_value})`;
    case 'adjunto': return html`Adjuntó un archivo: <em>${e.detail}</em>`;
    default: return html`${e.type}`;
  }
}
const eventBody = (e) => (['comentario', 'solucion', 'reapertura'].includes(e.type) && e.detail ? html`<div class="body pre">${e.detail}</div>` : '');

export default async function ticketDetail({ el, user, params, navigate }) {
  const id = params.id;
  const cfg = await getConfig();

  // Ejecuta una acción de un formulario: bloquea el botón, muestra errores en línea y refresca la vista.
  async function run(form, action, okMessage) {
    const btn = form.querySelector('[type="submit"]');
    if (btn) btn.disabled = true;
    clearFieldErrors(form);
    try {
      const r = await action();
      toast(okMessage || (r && r.message) || 'Listo.');
      await draw();
    } catch (err) {
      showFormError(form, err instanceof ApiError ? err : new ApiError('Ocurrió un error inesperado.', 0));
      if (btn) btn.disabled = false;
    }
  }

  async function draw() {
    const d = await api(`/tickets/${id}`);
    const { ticket: t, events, attachments, can } = d;
    const [staffList, catalog] = await Promise.all([can.assign ? api('/staff') : [], can.manage ? getCatalog() : null]);
    const prioOptions = catalog ? catalog.priorities.map((p) => ({ value: p.id, label: p.name })) : [];
    document.title = `${t.code} | Mesa de Ayuda TIC`;

    render(el, html`
      <div class="page-title"><div>
        <p class="small"><a href="#/tickets">← Volver al listado</a></p>
        <h1>${t.code} · ${t.title}</h1>
        <p class="btn-row">${statusPill(t.status)} ${priorityPill(t.priority, t.priority_level)} ${t.reopen_count ? html`<span class="tag">Reabierto ${t.reopen_count} vez/veces</span>` : ''}</p>
      </div>
      ${can.reopen ? html`<button class="secondary" id="reopenBtn" type="button">Reabrir ticket</button>` : ''}</div>

      <div class="detail-grid">
        <div>
          <section class="panel" aria-labelledby="hInfo"><h2 id="hInfo">Información</h2>
            <dl class="facts">
              <dt>Solicitante</dt><dd>${t.requester} <span class="muted">(${t.requester_username}${t.requester_email ? ` · ${t.requester_email}` : ''})</span></dd>
              <dt>Área</dt><dd>${t.department || '—'}</dd>
              <dt>Ubicación</dt><dd>${t.location || '—'}</dd>
              <dt>Contacto</dt><dd>${t.contact || '—'}</dd>
              <dt>Categoría</dt><dd>${t.category} / ${t.subcategory}</dd>
              <dt>Impacto · Urgencia</dt><dd>${t.impact} · ${t.urgency}</dd>
              <dt>Técnico</dt><dd>${t.technician || html`<span class="muted">Sin asignar</span>`}</dd>
              <dt>Creado</dt><dd>${fmtDateTime(t.created_at)}</dd>
              <dt>Asignado</dt><dd>${fmtDateTime(t.assigned_at)}</dd>
              <dt>Resuelto</dt><dd>${fmtDateTime(t.resolved_at)}</dd>
              <dt>Cerrado</dt><dd>${fmtDateTime(t.closed_at)}</dd>
            </dl>
            <h3>Descripción</h3><div class="pre">${t.description}</div>
            ${t.solution ? html`<h3>Solución aplicada</h3><div class="callout pre">${t.solution}</div>` : ''}
          </section>

          <section class="panel" aria-labelledby="hHist"><h2 id="hHist">Historial</h2>
            <ol class="timeline">${events.map((e) => html`<li class="${e.is_internal ? 'internal' : ''}">
              <div>${eventLine(e)}</div>
              <div class="when">${e.author || 'Sistema'}${e.author_role ? ` (${roleLabel(e.author_role)})` : ''} · ${fmtDateTime(e.created_at)}</div>${eventBody(e)}</li>`)}</ol>
          </section>

          ${can.comment ? html`<section class="panel" aria-labelledby="hCom"><h2 id="hCom">Agregar comentario</h2>
            <form id="commentForm" novalidate><div class="form-error" role="alert" hidden></div>
              ${fieldHtml({ name: 'message', label: 'Comentario', type: 'textarea', rows: 3, required: true, maxlength: 2000 })}
              ${can.internalNote ? fieldHtml({ name: 'is_internal', type: 'checkbox', label: 'Nota interna (el solicitante no la verá)' }) : ''}
              <button class="primary" type="submit">Publicar</button></form></section>` : ''}
        </div>

        <div>
          ${can.manage ? html`<section class="panel" aria-labelledby="hMan"><h2 id="hMan">Gestionar</h2>
            <form id="manageForm" novalidate><div class="form-error" role="alert" hidden></div>
              ${fieldHtml({ name: 'status', label: 'Estado', type: 'select', options: [{ value: '', label: `${t.status} (sin cambio)` }, ...MANAGE_STATUSES.filter((s) => s !== t.status)] }, '')}
              ${fieldHtml({ name: 'priority_id', label: 'Prioridad', type: 'select', options: prioOptions }, t.priority_id)}
              ${fieldHtml({ name: 'solution', label: 'Solución aplicada', type: 'textarea', rows: 5, maxlength: 5000, hint: 'Obligatoria para marcar como Resuelto o Cerrado.' }, t.solution || '')}
              <button class="primary" type="submit">Guardar cambios</button></form></section>` : ''}

          ${can.assign ? html`<section class="panel" aria-labelledby="hAsg"><h2 id="hAsg">${t.technician_id ? 'Reasignar' : 'Asignar técnico'}</h2>
            <form id="assignForm" novalidate><div class="form-error" role="alert" hidden></div>
              ${fieldHtml({ name: 'technician_id', label: 'Técnico', type: 'select', required: true, placeholder: 'Selecciona…', options: staffList.filter((s) => s.id !== t.technician_id).map((s) => ({ value: s.id, label: s.name })) })}
              <button class="primary" type="submit">Asignar</button></form></section>`
            : can.assignSelf ? html`<section class="panel"><h2>Sin técnico</h2><p class="muted">Este caso está libre. Tómalo para empezar a atenderlo.</p><button class="primary" id="takeBtn" type="button">Tomar este caso</button></section>` : ''}

          <section class="panel" aria-labelledby="hAtt"><h2 id="hAtt">Adjuntos</h2>
            ${attachments.length ? html`<ul class="attach-list">${attachments.map((a) => html`<li><span><strong>${a.original_name}</strong><br><span class="muted small">${fmtSize(a.size)} · ${a.uploader} · ${fmtDateTime(a.created_at)}</span></span><button class="action" type="button" data-download="${a.id}" data-name="${a.original_name}">Descargar</button></li>`)}</ul>` : html`<p class="muted">Sin archivos adjuntos.</p>`}
            ${can.attach && attachments.length < cfg.maxAttachments ? html`<form id="attachForm" novalidate><div class="form-error" role="alert" hidden></div>
              <div class="field"><label for="f_file">Agregar archivo</label><input type="file" id="f_file" name="file" accept="${cfg.uploadExtensions.map((e) => '.' + e).join(',')}">
              <small class="hint">${cfg.maxUploadMb} MB máx. Tipos: ${cfg.uploadExtensions.join(', ')}.</small></div>
              <button class="secondary" type="submit">Subir archivo</button></form>` : ''}
          </section>
        </div>
      </div>`);
    bind(t, can);
  }

  function bind(t, can) {
    const $ = (s) => el.querySelector(s);
    const manage = $('#manageForm');
    if (manage) manage.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = formData(manage);
      const body = {};
      if (f.status) body.status = f.status;
      if (f.solution !== (t.solution || '') && f.solution.trim()) body.solution = f.solution;
      if (String(f.priority_id) !== String(t.priority_id)) body.priority_id = f.priority_id;
      if (body.status === 'Cerrado') {
        const ok = await confirmDialog('Cerrar ticket', 'Una vez cerrado ya no podrá modificarse; solo podrá reabrirse indicando un motivo. ¿Confirmas el cierre?', 'Cerrar ticket');
        if (!ok) return;
      }
      run(manage, () => api(`/tickets/${t.id}`, { method: 'PATCH', body }));
    });
    const assign = $('#assignForm');
    if (assign) assign.addEventListener('submit', (e) => { e.preventDefault(); run(assign, () => api(`/tickets/${t.id}/assign`, { method: 'POST', body: formData(assign) })); });
    const take = $('#takeBtn');
    if (take) take.addEventListener('click', async () => {
      take.disabled = true;
      try { const r = await api(`/tickets/${t.id}/assign`, { method: 'POST', body: { technician_id: user.id } }); toast(r.message); await draw(); }
      catch (err) { toast(err.message, 'error'); take.disabled = false; }
    });
    const comment = $('#commentForm');
    if (comment) comment.addEventListener('submit', (e) => { e.preventDefault(); run(comment, () => api(`/tickets/${t.id}/comments`, { method: 'POST', body: formData(comment) })); });
    const reopen = $('#reopenBtn');
    if (reopen) reopen.addEventListener('click', async () => {
      const ok = await formDialog({
        title: 'Reabrir ticket', intro: 'Cuéntanos por qué el caso necesita atención de nuevo. Quedará registrado en el historial.',
        fields: [{ name: 'reason', label: 'Motivo de la reapertura', type: 'textarea', required: true, maxlength: 1000, hint: 'Mínimo 10 caracteres.' }],
        submitLabel: 'Reabrir ticket', onSubmit: (d) => api(`/tickets/${t.id}/reopen`, { method: 'POST', body: d })
      });
      if (ok) { toast('Ticket reabierto.'); await draw(); }
    });
    const attach = $('#attachForm');
    if (attach) attach.addEventListener('submit', async (e) => {
      e.preventDefault();
      const file = attach.querySelector('#f_file').files[0];
      clearFieldErrors(attach);
      if (!file) return showFormError(attach, new ApiError('Selecciona un archivo.', 0));
      const btn = attach.querySelector('[type="submit"]');
      btn.disabled = true;
      const r = await uploadFiles(t.id, [file]);
      if (r.failed.length) { showFormError(attach, new ApiError(`${r.failed[0].name}: ${r.failed[0].message}`, 0)); btn.disabled = false; }
      else { toast('Archivo adjuntado.'); await draw(); }
    });
    el.querySelectorAll('[data-download]').forEach((b) =>
      b.addEventListener('click', async () => {
        b.disabled = true;
        try { await download(`/attachments/${b.dataset.download}/download`, b.dataset.name); }
        catch (err) { toast(err.message, 'error'); }
        finally { b.disabled = false; }
      })
    );
  }

  await draw();
}
