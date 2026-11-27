import { api, ApiError } from '../api.js';
import { html, render, fieldHtml, formData, clearFieldErrors, showFormError, toast, priorityPill, fmtSize } from '../ui.js';
import { getCatalog, getConfig, uploadFiles, suggestPriority } from './shared.js';

export default async function ticketNew({ el, user, navigate }) {
  const [catalog, cfg] = await Promise.all([getCatalog(), getConfig()]);
  const cats = catalog.categories;
  const prios = catalog.priorities;
  render(el, html`
    <div class="page-title"><div><h1>Nueva solicitud</h1><p class="muted">Describe el problema o el servicio que necesitas. El equipo TIC la recibirá de inmediato.</p></div></div>
    <form id="ticketForm" class="panel" novalidate>
      <div class="form-error" role="alert" hidden></div>
      <div class="form-grid">
        ${fieldHtml({ name: 'title', label: 'Título', required: true, maxlength: 160, full: true, hint: 'Resume el problema en una frase. Ej.: “No tengo internet en mi puesto”.' })}
        ${fieldHtml({ name: 'category_id', label: 'Categoría', type: 'select', required: true, placeholder: 'Selecciona…', options: cats.map((c) => ({ value: c.id, label: c.name })) })}
        ${fieldHtml({ name: 'subcategory_id', label: 'Tipo de requerimiento', type: 'select', required: true, placeholder: 'Primero elige la categoría', options: [], disabled: true })}
        ${fieldHtml({ name: 'impact', label: 'Impacto', type: 'select', options: [{ value: 'Bajo', label: 'Bajo: solo me afecta a mí' }, { value: 'Medio', label: 'Medio: afecta a mi área' }, { value: 'Alto', label: 'Alto: afecta a varias áreas o a la operación' }], hint: '¿A cuántas personas o procesos afecta?' }, 'Medio')}
        ${fieldHtml({ name: 'urgency', label: 'Urgencia', type: 'select', options: [{ value: 'Baja', label: 'Baja: puede esperar' }, { value: 'Media', label: 'Media: necesito solución pronto' }, { value: 'Alta', label: 'Alta: no puedo trabajar' }], hint: '¿Qué tan pronto lo necesitas?' }, 'Media')}
        <div class="field full"><div class="callout" id="prioHint" aria-live="polite"></div></div>
        ${fieldHtml({ name: 'location', label: 'Ubicación', maxlength: 180, hint: 'Sede, piso u oficina.' })}
        ${fieldHtml({ name: 'department', label: 'Área', maxlength: 120 }, user.department)}
        ${fieldHtml({ name: 'contact', label: 'Contacto', maxlength: 160, hint: 'Teléfono, extensión o correo para ubicarte.' }, user.phone || user.email || '')}
        <div class="field"><label for="f_files">Adjuntar archivos (opcional)</label>
          <input type="file" id="f_files" multiple accept="${cfg.uploadExtensions.map((e) => '.' + e).join(',')}">
          <small class="hint">Hasta ${cfg.maxAttachments} archivos de ${cfg.maxUploadMb} MB: ${cfg.uploadExtensions.join(', ')}.</small>
          <small class="field-error" id="filesError" role="alert"></small></div>
        ${fieldHtml({ name: 'description', label: 'Descripción', type: 'textarea', required: true, rows: 6, full: true, hint: 'Qué pasó, desde cuándo y qué mensaje de error aparece, si lo hay.' })}
      </div>
      <div class="btn-row"><button class="primary" type="submit">Enviar solicitud</button><a href="#/tickets" class="secondary" role="button">Cancelar</a></div>
    </form>`);

  const form = el.querySelector('#ticketForm');
  const catSel = form.elements.category_id;
  const subSel = form.elements.subcategory_id;
  const hint = el.querySelector('#prioHint');

  const updateHint = () => {
    const p = suggestPriority(form.elements.impact.value, form.elements.urgency.value, prios);
    render(hint, html`Prioridad sugerida: ${priorityPill(p.name, p.level)} <span class="muted small">El equipo TIC puede ajustarla al revisar tu caso.</span>`);
  };
  updateHint();
  form.elements.impact.addEventListener('change', updateHint);
  form.elements.urgency.addEventListener('change', updateHint);
  catSel.addEventListener('change', () => {
    const c = cats.find((x) => String(x.id) === catSel.value);
    render(subSel, html`<option value="">${c ? 'Selecciona…' : 'Primero elige la categoría'}</option>${(c ? c.children : []).map((s) => html`<option value="${s.id}">${s.name}</option>`)}`);
    subSel.disabled = !c;
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type="submit"]');
    const files = [...form.querySelector('#f_files').files];
    const filesError = el.querySelector('#filesError');
    clearFieldErrors(form);
    filesError.textContent = '';
    if (files.length > cfg.maxAttachments) { filesError.textContent = `Máximo ${cfg.maxAttachments} archivos.`; return; }
    btn.disabled = true;
    try {
      const r = await api('/tickets', { method: 'POST', body: formData(form) });
      let msg = `${r.message} Prioridad: ${r.priority}.`;
      if (files.length) {
        const up = await uploadFiles(r.id, files);
        if (up.failed.length) toast(`La solicitud se creó, pero no se adjuntó: ${up.failed.map((f) => `${f.name} (${f.message})`).join('; ')}`, 'error');
        else msg += ` ${up.okCount} archivo(s) adjuntado(s) (${fmtSize(files.reduce((s, f) => s + f.size, 0))}).`;
      }
      toast(msg);
      navigate(`/tickets/${r.id}`);
    } catch (err) {
      showFormError(form, err instanceof ApiError ? err : new ApiError('Ocurrió un error inesperado.', 0));
      btn.disabled = false;
    }
  });
  form.elements.title.focus();
}
