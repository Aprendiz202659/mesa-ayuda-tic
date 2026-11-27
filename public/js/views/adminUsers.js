import { api } from '../api.js';
import { html, render, fieldHtml, formData, formDialog, toast, pager, roleLabel, ROLE_LABEL, fmtDate, confirmDialog } from '../ui.js';

const ROLE_OPTIONS = Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label }));

export default async function adminUsers({ el, user }) {
  const state = { q: '', role: '', active: '', page: 1 };

  async function draw() {
    const data = await api('/users', { query: { ...state, pageSize: 15 } });
    render(el, html`
      <div class="page-title"><div><h1>Usuarios</h1><p class="muted">Crea cuentas, asigna roles y desactiva accesos.</p></div>
        <button class="primary" id="newUser" type="button">Nuevo usuario</button></div>
      <form id="uFilters" class="panel" novalidate role="search" aria-label="Filtrar usuarios"><div class="filters">
        ${fieldHtml({ name: 'q', label: 'Buscar', type: 'search', placeholder: 'Nombre, usuario, correo o área' }, state.q)}
        ${fieldHtml({ name: 'role', label: 'Rol', type: 'select', placeholder: 'Todos', options: ROLE_OPTIONS }, state.role)}
        ${fieldHtml({ name: 'active', label: 'Estado', type: 'select', placeholder: 'Todos', options: [{ value: '1', label: 'Activos' }, { value: '0', label: 'Desactivados' }] }, state.active)}
      </div><button class="primary" type="submit">Filtrar</button></form>
      <section class="panel" aria-label="Usuarios">${data.items.length ? html`<div class="table-wrap" tabindex="0" role="region" aria-label="Tabla de usuarios"><table>
        <thead><tr><th>Nombre</th><th>Usuario</th><th>Área</th><th>Rol</th><th>Estado</th><th>Creado</th><th><span class="sr-only">Acciones</span></th></tr></thead>
        <tbody>${data.items.map((u) => html`<tr><td>${u.name}${u.email ? html`<br><small class="muted">${u.email}</small>` : ''}</td><td>${u.username}</td><td>${u.department || '—'}</td><td>${roleLabel(u.role)}</td>
          <td>${u.active ? html`<span class="pill st-resuelto"><span aria-hidden="true">✔</span>Activo</span>` : html`<span class="pill st-cerrado"><span aria-hidden="true">■</span>Desactivado</span>`}</td>
          <td class="nowrap">${fmtDate(u.created_at)}</td>
          <td class="nowrap"><button class="action" data-edit="${u.id}" type="button">Editar</button>${u.id !== user.id ? html` <button class="action" data-toggle="${u.id}" data-active="${u.active ? 1 : 0}" type="button">${u.active ? 'Desactivar' : 'Activar'}</button>` : ''}</td></tr>`)}</tbody></table></div>`
        : html`<div class="empty">No hay usuarios con esos filtros.</div>`}${pager(data)}</section>`);

    el.querySelector('#uFilters').addEventListener('submit', (e) => { e.preventDefault(); Object.assign(state, formData(e.target), { page: 1 }); draw(); });
    el.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => { if (!b.disabled) { state.page = Number(b.dataset.page); draw(); } }));
    el.querySelector('#newUser').addEventListener('click', async () => {
      const r = await formDialog({
        title: 'Nuevo usuario', submitLabel: 'Crear usuario', values: { active: true, role: 'solicitante' },
        fields: [
          { name: 'name', label: 'Nombre completo', required: true, maxlength: 120 },
          { name: 'username', label: 'Nombre de usuario', required: true, maxlength: 30, autocomplete: 'off', nocaps: true, hint: 'Con este usuario inicia sesión. 3 a 30 caracteres: letras sin tilde, números, punto, guion o guion bajo.' },
          { name: 'department', label: 'Área', required: true, maxlength: 120 },
          { name: 'email', label: 'Correo electrónico (opcional)', type: 'email' },
          { name: 'phone', label: 'Teléfono o extensión', maxlength: 30 },
          { name: 'role', label: 'Rol', type: 'select', required: true, options: ROLE_OPTIONS },
          { name: 'password', label: 'Contraseña inicial', type: 'password', required: true, autocomplete: 'new-password', hint: 'Mínimo 8 caracteres, con letra y número. Pide a la persona que la cambie al ingresar.' },
          { name: 'active', label: 'Cuenta activa', type: 'checkbox' }
        ],
        onSubmit: (d) => { if (!d.email) delete d.email; return api('/users', { method: 'POST', body: d }); }
      });
      if (r) { toast(r.message); await draw(); }
    });
    el.querySelectorAll('[data-edit]').forEach((b) =>
      b.addEventListener('click', async () => {
        const u = data.items.find((x) => String(x.id) === b.dataset.edit);
        const self = u.id === user.id;
        const r = await formDialog({
          title: `Editar a ${u.name}`, submitLabel: 'Guardar cambios', values: { ...u, email: u.email || '', password: '' },
          fields: [
            { name: 'name', label: 'Nombre completo', required: true, maxlength: 120 },
            { name: 'username', label: 'Nombre de usuario', required: true, maxlength: 30, autocomplete: 'off', nocaps: true, hint: 'Con este usuario inicia sesión. 3 a 30 caracteres: letras sin tilde, números, punto, guion o guion bajo.' },
            { name: 'department', label: 'Área', required: true, maxlength: 120 },
            { name: 'email', label: 'Correo electrónico (opcional)', type: 'email' },
            { name: 'phone', label: 'Teléfono o extensión', maxlength: 30 },
            { name: 'role', label: 'Rol', type: 'select', required: true, options: ROLE_OPTIONS, disabled: self, hint: self ? 'No puedes cambiar tu propio rol.' : '' },
            { name: 'password', label: 'Nueva contraseña (opcional)', type: 'password', autocomplete: 'new-password', hint: 'Déjala vacía para no cambiarla. Si la cambias, se cierran sus sesiones abiertas.' }
          ],
          onSubmit: (d) => { if (!d.password) delete d.password; return api(`/users/${u.id}`, { method: 'PATCH', body: d }); }
        });
        if (r) { toast(r.message); await draw(); }
      })
    );
    el.querySelectorAll('[data-toggle]').forEach((b) =>
      b.addEventListener('click', async () => {
        const u = data.items.find((x) => String(x.id) === b.dataset.toggle);
        const deactivate = b.dataset.active === '1';
        const ok = await confirmDialog(deactivate ? `Desactivar a ${u.name}` : `Activar a ${u.name}`,
          deactivate ? 'Perderá el acceso de inmediato y se cerrarán sus sesiones. Sus solicitudes se conservan.' : 'Podrá volver a iniciar sesión.',
          deactivate ? 'Desactivar' : 'Activar', deactivate);
        if (!ok) return;
        try { const r = await api(`/users/${u.id}`, { method: 'PATCH', body: { active: !deactivate } }); toast(r.message); await draw(); }
        catch (err) { toast(err.message, 'error'); }
      })
    );
  }
  await draw();
}
