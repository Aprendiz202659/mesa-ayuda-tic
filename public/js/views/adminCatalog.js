import { api } from '../api.js';
import { html, render, formDialog, toast } from '../ui.js';
import { getCatalog } from './shared.js';

const activePill = (a) => (a ? html`<span class="pill st-resuelto"><span aria-hidden="true">✔</span>Activa</span>` : html`<span class="pill st-cerrado"><span aria-hidden="true">■</span>Inactiva</span>`);

export default async function adminCatalog({ el }) {
  async function draw() {
    const cat = await getCatalog(true);
    render(el, html`
      <div class="page-title"><div><h1>Categorías y prioridades</h1><p class="muted">Lo que se desactiva deja de ofrecerse en solicitudes nuevas; las solicitudes existentes no cambian.</p></div></div>
      <section class="panel" aria-labelledby="hCats"><div class="page-title"><h2 id="hCats">Categorías</h2><button class="primary" id="newCat" type="button">Nueva categoría</button></div>
        ${cat.categories.map((c) => html`<div class="panel">
          <div class="btn-row"><h3>${c.name}</h3>${activePill(c.active)}<span class="right btn-row">
            <button class="action" data-addsub="${c.id}" type="button">Agregar tipo</button>
            <button class="action" data-editcat="${c.id}" type="button">Editar</button>
            <button class="action" data-togglecat="${c.id}" data-active="${c.active ? 1 : 0}" type="button">${c.active ? 'Desactivar' : 'Activar'}</button></span></div>
          ${c.children.length ? html`<ul class="attach-list">${c.children.map((s) => html`<li><span>${s.name} ${s.active ? '' : activePill(false)}</span><span class="btn-row">
            <button class="action" data-editcat="${s.id}" type="button">Editar</button>
            <button class="action" data-togglecat="${s.id}" data-active="${s.active ? 1 : 0}" type="button">${s.active ? 'Desactivar' : 'Activar'}</button></span></li>`)}</ul>` : html`<p class="muted small">Sin tipos de requerimiento.</p>`}</div>`)}
      </section>
      <section class="panel" aria-labelledby="hPri"><div class="page-title"><h2 id="hPri">Prioridades</h2><button class="primary" id="newPri" type="button">Nueva prioridad</button></div>
        <p class="muted">El nivel ordena la prioridad (1 = más baja). La prioridad sugerida se reparte entre las activas según impacto y urgencia.</p>
        <div class="table-wrap" tabindex="0" role="region" aria-label="Prioridades"><table><thead><tr><th>Nombre</th><th class="num">Nivel</th><th>Descripción</th><th>Estado</th><th><span class="sr-only">Acciones</span></th></tr></thead>
          <tbody>${cat.priorities.map((p) => html`<tr><td><strong>${p.name}</strong></td><td class="num">${p.level}</td><td>${p.description || '—'}</td><td>${activePill(p.active)}</td>
            <td class="nowrap"><button class="action" data-editpri="${p.id}" type="button">Editar</button> <button class="action" data-togglepri="${p.id}" data-active="${p.active ? 1 : 0}" type="button">${p.active ? 'Desactivar' : 'Activar'}</button></td></tr>`)}</tbody></table></div></section>`);

    const allCats = cat.categories.flatMap((c) => [c, ...c.children]);
    const catFields = [
      { name: 'name', label: 'Nombre', required: true, maxlength: 120 },
      { name: 'description', label: 'Descripción', maxlength: 255 }
    ];
    const priFields = [
      { name: 'name', label: 'Nombre', required: true, maxlength: 60 },
      { name: 'level', label: 'Nivel', type: 'number', required: true, hint: 'Número entero de 1 a 20. Mayor = más urgente.' },
      { name: 'description', label: 'Descripción', maxlength: 255 }
    ];
    const refresh = async (r) => { if (r) { toast(r.message); await draw(); } };
    const on = (sel, fn) => el.querySelectorAll(sel).forEach((b) => b.addEventListener('click', () => fn(b)));
    const toggle = async (path, b) => {
      try { const r = await api(path, { method: 'PATCH', body: { active: b.dataset.active !== '1' } }); await refresh(r); }
      catch (err) { toast(err.message, 'error'); }
    };

    el.querySelector('#newCat').addEventListener('click', async () =>
      refresh(await formDialog({ title: 'Nueva categoría', fields: catFields, submitLabel: 'Crear', onSubmit: (d) => api('/categories', { method: 'POST', body: d }) })));
    on('[data-addsub]', async (b) => {
      const parent = allCats.find((c) => String(c.id) === b.dataset.addsub);
      await refresh(await formDialog({ title: `Nuevo tipo en “${parent.name}”`, fields: catFields, submitLabel: 'Crear', onSubmit: (d) => api('/categories', { method: 'POST', body: { ...d, parent_id: parent.id } }) }));
    });
    on('[data-editcat]', async (b) => {
      const c = allCats.find((x) => String(x.id) === b.dataset.editcat);
      await refresh(await formDialog({ title: 'Editar', fields: catFields, values: c, submitLabel: 'Guardar', onSubmit: (d) => api(`/categories/${c.id}`, { method: 'PATCH', body: d }) }));
    });
    on('[data-togglecat]', (b) => toggle(`/categories/${b.dataset.togglecat}`, b));
    el.querySelector('#newPri').addEventListener('click', async () =>
      refresh(await formDialog({ title: 'Nueva prioridad', fields: priFields, submitLabel: 'Crear', onSubmit: (d) => api('/priorities', { method: 'POST', body: d }) })));
    on('[data-editpri]', async (b) => {
      const p = cat.priorities.find((x) => String(x.id) === b.dataset.editpri);
      await refresh(await formDialog({ title: 'Editar prioridad', fields: priFields, values: p, submitLabel: 'Guardar', onSubmit: (d) => api(`/priorities/${p.id}`, { method: 'PATCH', body: d }) }));
    });
    on('[data-togglepri]', (b) => toggle(`/priorities/${b.dataset.togglepri}`, b));
  }
  await draw();
}
