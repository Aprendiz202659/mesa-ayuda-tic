import { html, render, icon, initials, roleLabel } from '../ui.js';

export default async function profile({ el, user, changePassword }) {
  const row = (label, value) => html`<dt>${label}</dt><dd>${value || html`<span class="muted">No registrado</span>`}</dd>`;
  render(el, html`
    <div class="page-title"><div><h1>Mi perfil</h1><p class="muted">Tu información de cuenta en la mesa de ayuda.</p></div></div>
    <section class="card" aria-labelledby="hProf">
      <div class="btn-row"><span class="avatar lg" aria-hidden="true">${initials(user.name)}</span>
        <div><h2 id="hProf">${user.name}</h2><span class="tag">${roleLabel(user.role)}</span></div></div>
      <dl class="facts">${row('Usuario', user.username)}${row('Correo', user.email)}${row('Área', user.department)}${row('Teléfono', user.phone)}${row('Rol', roleLabel(user.role))}</dl>
      <p class="muted small">Si algún dato es incorrecto, pide a un administrador que lo actualice.</p>
      <div class="btn-row"><button class="primary" id="pwd" type="button">${icon('key', { size: 18 })} Cambiar contraseña</button></div>
    </section>`);
  el.querySelector('#pwd').addEventListener('click', changePassword);
}
