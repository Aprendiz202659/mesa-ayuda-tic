// Portal sencillo del solicitante: lo único que ve un usuario que no es del equipo TIC.
// Tres pantallas: Inicio (mis solicitudes), Reportar un problema y Ver mi solicitud.
// Sin menú lateral, sin indicadores ni jerga técnica (prioridad, impacto, categoría…).
import { api, download, ApiError } from '../api.js';
import { html, raw, render, icon, toast, fmtShort, fmtSize, clearFieldErrors, showFormError, formDialog } from '../ui.js';
import { getCatalog, getConfig, uploadFiles } from './shared.js';

// Estado del flujo dicho en palabras sencillas + clase de color + paso (1 a 4) del avance.
const STATUS = {
  Nuevo: { label: 'Recibida', cls: 'nuevo', step: 1 },
  Asignado: { label: 'Asignada a un técnico', cls: 'asignado', step: 2 },
  'En proceso': { label: 'En atención', cls: 'proceso', step: 3 },
  'En espera del usuario': { label: 'Esperando tu respuesta', cls: 'espera', step: 3 },
  Reabierto: { label: 'Reabierta', cls: 'reabierto', step: 3 },
  Resuelto: { label: 'Solucionada', cls: 'resuelto', step: 4 },
  Cerrado: { label: 'Cerrada', cls: 'cerrado', step: 4 }
};
const STEPS = ['Recibida', 'Asignada', 'En atención', 'Solucionada'];
const meta = (s) => STATUS[s] || { label: s, cls: 'nuevo', step: 1 };
const statusTag = (s) => html`<span class="p-status st-${meta(s).cls}"><span class="p-dot" aria-hidden="true"></span>${meta(s).label}</span>`;

function statusMessage(t) {
  const who = t.technician || 'un técnico';
  switch (t.status) {
    case 'Nuevo': return 'Recibimos tu solicitud. En breve un técnico la tomará.';
    case 'Asignado': return `${who} tiene tu caso y pronto empezará a revisarlo.`;
    case 'En proceso': return `${who} está trabajando en tu caso.`;
    case 'En espera del usuario': return `${who} necesita que le respondas para poder continuar. Escríbele abajo.`;
    case 'Reabierto': return 'Reabriste la solicitud. El equipo TIC la revisará de nuevo.';
    case 'Resuelto': return 'El técnico marcó el problema como solucionado. Si sigue fallando, puedes reabrirla.';
    case 'Cerrado': return 'Esta solicitud está cerrada. Si el problema volvió, puedes reabrirla.';
    default: return '';
  }
}

// Íconos para las categorías que trae el sistema; cualquier otra usa uno genérico.
const CAT_ICON = [
  [/red|conect|internet/i, 'wifi'], [/hardware|equipo/i, 'monitor'], [/software|aplica/i, 'apps'],
  [/cuenta|acceso/i, 'lock'], [/correo|comunica/i, 'mail'], [/seguridad/i, 'shield'],
  [/manten/i, 'tools'], [/servicio/i, 'plus']
];
const catIcon = (name) => (CAT_ICON.find(([re]) => re.test(name)) || [null, 'help'])[1];

// ¿Qué tanto le afecta? Una sola pregunta en lugar de impacto + urgencia.
const AFFECT = [
  { value: 'low', label: 'Puedo seguir trabajando', impact: 'Bajo', urgency: 'Baja' },
  { value: 'mid', label: 'Trabajo con dificultad', impact: 'Medio', urgency: 'Media' },
  { value: 'high', label: 'No puedo trabajar', impact: 'Alto', urgency: 'Alta' }
];

// El título se arma con la primera frase de la descripción (el usuario solo escribe una vez).
function titleFrom(text, fallback) {
  const first = text.trim().split(/[\n.!?]/)[0].trim();
  let t = first.length >= 5 ? first : `${fallback}: ${text.trim()}`;
  if (t.length > 80) t = `${t.slice(0, 80).replace(/\s+\S*$/, '')}…`;
  return t;
}

/* ---------------- Marco ---------------- */
export function showPortal(app, { user, onLogout, changePassword }) {
  render(app, html`<div class="portal">
    <header class="p-top">
      <a class="p-brand" href="#/"><img src="img/logo-empresa.png" alt=""><span><b>Mesa de Ayuda TIC</b><small>Seguridad Nacional</small></span></a>
      <div class="p-user">
        <span class="p-name">${user.name}</span>
        <button class="p-link" type="button" id="pPwd" aria-label="Cambiar contraseña">${icon('key', { size: 18 })}<span>Contraseña</span></button>
        <button class="p-link" type="button" id="pOut" aria-label="Salir">${icon('logout', { size: 18 })}<span>Salir</span></button>
      </div>
    </header>
    <main id="main" class="p-main" tabindex="-1"></main>
    <footer class="p-foot" id="pFoot"></footer>
  </div>`);
  document.getElementById('pOut').addEventListener('click', onLogout);
  document.getElementById('pPwd').addEventListener('click', changePassword);
  getConfig().then((cfg) => {
    const bits = [cfg.supportPhone && html`${icon('phone', { size: 16 })} ${cfg.supportPhone}`, cfg.supportEmail && html`${icon('mail', { size: 16 })} <a href="mailto:${cfg.supportEmail}">${cfg.supportEmail}</a>`].filter(Boolean);
    render(document.getElementById('pFoot'), bits.length ? html`¿Es urgente? Llama a soporte TIC: ${bits.map((b, i) => html`${i ? ' · ' : ''}<span class="nowrap">${b}</span>`)}` : html``);
  }).catch(() => {});
}

let navToken = 0;
export async function portalRoute(user) {
  const main = document.getElementById('main');
  if (!main) return;
  const token = ++navToken;
  const h = location.hash.replace(/^#/, '');
  const caseMatch = /^\/(?:caso|tickets)\/(\d+)/.exec(h);
  const holder = document.createElement('div');
  main.replaceChildren(holder);
  window.scrollTo(0, 0);
  render(holder, html`<div class="loading" role="status">Cargando…</div>`);
  try {
    if (h.startsWith('/nueva') || h.startsWith('/tickets/new')) {
      document.title = 'Reportar un problema | Mesa de Ayuda TIC';
      await newRequest(holder, user);
    } else if (caseMatch) {
      document.title = 'Mi solicitud | Mesa de Ayuda TIC';
      await caseView(holder, user, caseMatch[1]);
    } else {
      document.title = 'Inicio | Mesa de Ayuda TIC';
      await home(holder, user);
    }
    if (token === navToken) main.focus({ preventScroll: true });
  } catch (err) {
    if (token !== navToken || (err instanceof ApiError && err.status === 401)) return;
    render(holder, html`<div class="p-card p-center" role="alert"><h1>No pudimos cargar esta página</h1>
      <p class="muted">${err instanceof ApiError ? err.message : 'Ocurrió un error inesperado.'}</p>
      <div class="p-actions"><button class="p-btn" type="button" id="retry">Reintentar</button><a class="p-btn ghost" href="#/">Ir al inicio</a></div></div>`);
    holder.querySelector('#retry').addEventListener('click', () => portalRoute(user));
  }
}

/* ---------------- Inicio ---------------- */
async function home(el, user) {
  const first = user.name.split(' ')[0];
  let page = 1;
  let items = [];
  let total = 0;
  const load = async () => {
    const r = await api('/tickets', { query: { page, pageSize: 10 } });
    items = items.concat(r.items);
    total = r.total;
  };
  await load();

  const draw = () => {
    const waiting = items.filter((t) => t.status === 'En espera del usuario');
    render(el, html`
      <section class="p-hero">
        <h1>Hola, ${first}</h1>
        <p>¿Tienes un problema con tu computador, internet, el correo o algún programa? Cuéntanos y te ayudamos.</p>
        <a class="p-btn big" href="#/nueva">${icon('plus', { size: 24 })}Reportar un problema</a>
      </section>

      ${waiting.map((t) => html`<a class="p-alert" href="#/caso/${t.id}">${icon('alert', { size: 22 })}
        <span><b>El técnico espera tu respuesta</b> en “${t.title}”.</span><span class="p-alert-go">Responder ${icon('arrow', { size: 16 })}</span></a>`)}

      <section class="p-card" aria-labelledby="hMine">
        <h2 id="hMine">Mis solicitudes</h2>
        ${items.length ? html`<ul class="p-list">${items.map((t) => html`<li><a href="#/caso/${t.id}">
            <span class="p-list-main"><b>${t.title}</b><small>${t.code} · ${fmtShort(t.created_at)}</small></span>
            ${statusTag(t.status)}${icon('chevron', { size: 20, cls: 'p-go' })}</a></li>`)}</ul>
          ${items.length < total ? html`<button class="p-btn ghost wide" type="button" id="more">Ver más</button>` : ''}`
          : html`<p class="p-empty">Todavía no has reportado ningún problema.<br>Cuando lo hagas, aquí verás cómo va.</p>`}
      </section>`);
    const more = el.querySelector('#more');
    if (more) more.addEventListener('click', async () => { more.disabled = true; page += 1; await load(); draw(); });
  };
  draw();
}

/* ---------------- Reportar un problema ---------------- */
async function newRequest(el, user) {
  const [catalog, cfg] = await Promise.all([getCatalog(), getConfig()]);
  const cats = catalog.categories;
  render(el, html`
    <a class="p-back" href="#/">${icon('back', { size: 18 })}Volver</a>
    <form class="p-card p-form" id="newForm" novalidate>
      <h1>Reportar un problema</h1>
      <div class="form-error" role="alert" hidden></div>

      <fieldset class="p-q"><legend><span class="p-num">1</span>¿Con qué necesitas ayuda?</legend>
        <div class="p-tiles">${cats.map((c) => html`<label class="p-tile"><input type="radio" name="category_id" value="${c.id}">
          <span>${icon(catIcon(c.name), { size: 30 })}<b>${c.name}</b></span></label>`)}</div>
        <small class="field-error" data-error-for="category_id" role="alert"></small>
      </fieldset>

      <div class="p-q" id="subWrap" hidden>
        <label for="p_sub" class="p-legend"><span class="p-num">2</span>¿Qué pasa exactamente?</label>
        <select id="p_sub" name="subcategory_id"></select>
        <small class="field-error" data-error-for="subcategory_id" role="alert"></small>
      </div>

      <div class="p-q">
        <label for="p_desc" class="p-legend"><span class="p-num" id="nDesc">2</span>Cuéntanos qué pasa</label>
        <textarea id="p_desc" name="description" rows="5" maxlength="5000" placeholder="Ej.: Desde esta mañana el computador no se conecta a internet. Sale el mensaje “Sin conexión”."></textarea>
        <small class="field-error" data-error-for="description" role="alert"></small>
        <small class="field-error" data-error-for="title" role="alert"></small>
      </div>

      <fieldset class="p-q"><legend><span class="p-num" id="nAffect">3</span>¿Puedes seguir trabajando?</legend>
        <div class="p-choices">${AFFECT.map((a, i) => html`<label class="p-choice ${a.value}"><input type="radio" name="affect" value="${a.value}"${i === 1 ? raw(' checked') : ''}><span>${a.label}</span></label>`)}</div>
      </fieldset>

      <details class="p-more">
        <summary>Agregar ubicación o una foto (opcional)</summary>
        <label for="p_loc">¿Dónde estás?</label>
        <input id="p_loc" name="location" maxlength="180" placeholder="Ej.: Sede principal, piso 2, oficina de Contabilidad">
        <label for="p_files">Foto o archivo del error</label>
        <input type="file" id="p_files" multiple accept="${cfg.uploadExtensions.map((e) => '.' + e).join(',')}">
        <small class="hint">Hasta ${cfg.maxAttachments} archivos de ${cfg.maxUploadMb} MB.</small>
      </details>

      <div class="p-actions"><button class="p-btn big" type="submit">${icon('send', { size: 20 })}Enviar</button></div>
    </form>`);

  const form = el.querySelector('#newForm');
  // Al corregir un campo, se borra su mensaje de error.
  const clearErr = (name) => { const g = form.querySelector('.form-error'); if (g) g.hidden = true; const slot = form.querySelector(`[data-error-for="${name}"]`); if (slot) slot.textContent = ''; };
  form.addEventListener('input', (e) => { if (e.target.name) clearErr(e.target.name); });
  form.addEventListener('change', (e) => { if (e.target.name) clearErr(e.target.name); });
  const subWrap = el.querySelector('#subWrap');
  const sub = el.querySelector('#p_sub');
  form.querySelectorAll('input[name=category_id]').forEach((r) =>
    r.addEventListener('change', () => {
      const c = cats.find((x) => String(x.id) === r.value);
      render(sub, html`<option value="">Elige una opción…</option>${c.children.map((s) => html`<option value="${s.id}">${s.name}</option>`)}<option value="other">Otro / no estoy seguro</option>`);
      subWrap.hidden = false;
      el.querySelector('#nDesc').textContent = '3';
      el.querySelector('#nAffect').textContent = '4';
      sub.focus();
    })
  );

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFieldErrors(form);
    const btn = form.querySelector('[type=submit]');
    const catId = (form.querySelector('input[name=category_id]:checked') || {}).value;
    const cat = cats.find((x) => String(x.id) === catId);
    const desc = form.elements.description.value.trim();
    const fields = {};
    if (!cat) fields.category_id = 'Elige con qué necesitas ayuda.';
    else if (!sub.value) fields.subcategory_id = 'Elige una opción. Si no sabes, elige “Otro / no estoy seguro”.';
    if (desc.length < 10) fields.description = 'Cuéntanos un poco más (mínimo 10 caracteres).';
    if (Object.keys(fields).length) return showFormError(form, new ApiError('Falta completar algunos datos.', 400, fields));

    // "Otro / no estoy seguro" usa el primer tipo de la categoría; el técnico lo corrige si hace falta.
    const subId = sub.value === 'other' ? cat.children[0].id : Number(sub.value);
    const subName = (cat.children.find((s) => s.id === subId) || {}).name || cat.name;
    const affect = AFFECT.find((a) => a.value === form.elements.affect.value) || AFFECT[1];
    const files = [...el.querySelector('#p_files').files];
    if (files.length > cfg.maxAttachments) return showFormError(form, new ApiError(`Puedes adjuntar máximo ${cfg.maxAttachments} archivos.`, 400));

    btn.disabled = true;
    try {
      const r = await api('/tickets', { method: 'POST', body: {
        title: titleFrom(desc, subName),
        description: sub.value === 'other' ? `${desc}\n\n(El usuario no estaba seguro del tipo de problema.)` : desc,
        category_id: cat.id, subcategory_id: subId,
        impact: affect.impact, urgency: affect.urgency,
        location: form.elements.location.value.trim()
      } });
      let warn = '';
      if (files.length) {
        const up = await uploadFiles(r.id, files);
        if (up.failed.length) warn = `No se pudo adjuntar: ${up.failed.map((f) => `${f.name} (${f.message})`).join('; ')}`;
      }
      render(el, html`<div class="p-card p-center p-done">
        <span class="p-done-icon">${icon('check', { size: 48 })}</span>
        <h1>¡Listo! Recibimos tu solicitud</h1>
        <p>Tu número de caso es <b>${r.code}</b>.<br>Un técnico la revisará pronto. Puedes ver cómo va desde el inicio.</p>
        ${warn ? html`<p class="p-warn">${warn}</p>` : ''}
        <div class="p-actions"><a class="p-btn" href="#/caso/${r.id}">Ver mi solicitud</a><a class="p-btn ghost" href="#/">Volver al inicio</a></div></div>`);
      el.querySelector('.p-btn').focus();
    } catch (err) {
      showFormError(form, err instanceof ApiError ? err : new ApiError('Ocurrió un error inesperado.', 0));
      btn.disabled = false;
    }
  });
}

/* ---------------- Ver mi solicitud ---------------- */
async function caseView(el, user, id) {
  const { ticket: t, events, attachments, can } = await api(`/tickets/${id}`);
  const m = meta(t.status);
  const messages = events.filter((e) => e.type === 'comentario' || e.type === 'reapertura' || (e.type === 'solucion' && e.detail));
  const solved = t.status === 'Resuelto' || t.status === 'Cerrado';

  render(el, html`
    <a class="p-back" href="#/">${icon('back', { size: 18 })}Mis solicitudes</a>
    <section class="p-card">
      <div class="p-case-head"><div><h1>${t.title}</h1><p class="muted">Caso ${t.code} · ${fmtShort(t.created_at)}</p></div>${statusTag(t.status)}</div>
      <ol class="p-steps" aria-label="Avance: ${m.label}">${STEPS.map((s, i) => html`<li class="${i + 1 < m.step || solved ? 'done' : i + 1 === m.step ? 'now' : ''}"${i + 1 === m.step ? raw(' aria-current="step"') : ''}><span>${i + 1 < m.step || (solved && i === 3) ? icon('check', { size: 16 }) : i + 1}</span>${s}</li>`)}</ol>
      <p class="p-msg st-${m.cls}">${statusMessage(t)}</p>
      ${t.solution && solved ? html`<div class="p-solution"><b>Solución:</b> <span class="pre">${t.solution}</span></div>` : ''}
      ${can.reopen ? html`<div class="p-reopen"><span>¿El problema sigue?</span><button class="p-btn ghost" type="button" id="reopen">Reabrir la solicitud</button></div>` : ''}
    </section>

    <section class="p-card" aria-labelledby="hChat">
      <h2 id="hChat">${icon('chat', { size: 22 })}Conversación</h2>
      <ul class="p-chat">
        <li class="me"><div><b>Tú</b><small>${fmtShort(t.created_at)}</small></div><p class="pre">${t.description}</p></li>
        ${messages.map((e) => html`<li class="${e.user_id === user.id ? 'me' : 'them'}"><div><b>${e.user_id === user.id ? 'Tú' : e.author || 'Soporte TIC'}</b><small>${fmtShort(e.created_at)}</small></div>
          <p class="pre">${e.type === 'reapertura' ? `Reabrí la solicitud: ${e.detail}` : e.type === 'solucion' ? `Solución: ${e.detail}` : e.detail}</p></li>`)}
      </ul>
      ${attachments.length ? html`<div class="p-files">${attachments.map((a) => html`<button class="p-file" type="button" data-dl="${a.id}" data-name="${a.original_name}">${icon('clip', { size: 16 })}${a.original_name} <small>(${fmtSize(a.size)})</small></button>`)}</div>` : ''}
      ${can.comment ? html`<form class="p-reply" id="reply" novalidate>
        <div class="form-error" role="alert" hidden></div>
        <label for="p_msg" class="sr-only">Escribe un mensaje</label>
        <textarea id="p_msg" name="message" rows="3" maxlength="2000" placeholder="Escribe un mensaje al técnico…"></textarea>
        <small class="field-error" data-error-for="message" role="alert"></small>
        <div class="p-reply-bar"><label class="p-attach">${icon('clip', { size: 18 })}<span id="pFileLbl">Adjuntar</span><input type="file" id="p_rfiles" multiple hidden></label>
          <button class="p-btn" type="submit">${icon('send', { size: 18 })}Enviar</button></div>
      </form>` : html`<p class="muted small">La solicitud está cerrada. Si necesitas algo más, reábrela.</p>`}
    </section>`);

  el.querySelectorAll('[data-dl]').forEach((b) => b.addEventListener('click', async () => {
    try { await download(`/attachments/${b.dataset.dl}/download`, b.dataset.name); } catch (err) { toast(err.message, 'error'); }
  }));

  const reopen = el.querySelector('#reopen');
  if (reopen) reopen.addEventListener('click', async () => {
    const ok = await formDialog({
      title: 'Reabrir la solicitud', submitLabel: 'Reabrir',
      fields: [{ name: 'reason', label: '¿Qué sigue fallando?', type: 'textarea', required: true, rows: 3, maxlength: 1000 }],
      onSubmit: (d) => api(`/tickets/${t.id}/reopen`, { method: 'POST', body: d })
    });
    if (ok) { toast('Reabriste la solicitud. El técnico la revisará de nuevo.'); await caseView(el, user, id); }
  });

  const reply = el.querySelector('#reply');
  if (reply) {
    const fileInput = reply.querySelector('#p_rfiles');
    fileInput.addEventListener('change', () => {
      reply.querySelector('#pFileLbl').textContent = fileInput.files.length ? `${fileInput.files.length} archivo(s)` : 'Adjuntar';
    });
    reply.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearFieldErrors(reply);
      const msg = reply.elements.message.value.trim();
      const files = [...fileInput.files];
      if (!msg && !files.length) return showFormError(reply, new ApiError('Escribe un mensaje o adjunta un archivo.', 400, { message: 'Escribe tu mensaje.' }));
      const btn = reply.querySelector('[type=submit]');
      btn.disabled = true;
      try {
        if (msg) await api(`/tickets/${t.id}/comments`, { method: 'POST', body: { message: msg } });
        if (files.length) {
          const up = await uploadFiles(t.id, files);
          if (up.failed.length) toast(`No se pudo adjuntar: ${up.failed.map((f) => `${f.name} (${f.message})`).join('; ')}`, 'error');
        }
        toast('Mensaje enviado.');
        await caseView(el, user, id);
      } catch (err) {
        showFormError(reply, err instanceof ApiError ? err : new ApiError('Ocurrió un error inesperado.', 0));
        btn.disabled = false;
      }
    });
  }
}
