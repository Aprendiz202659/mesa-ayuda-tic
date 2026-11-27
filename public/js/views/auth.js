import { api, session, ApiError } from '../api.js';
import { html, render, formData, clearFieldErrors, showFormError, fieldHtml } from '../ui.js';
import { getConfig } from './shared.js';

const USERNAME_HINT = 'Con este usuario vas a iniciar sesión. De 3 a 30 caracteres: letras sin tilde, números, punto, guion o guion bajo. Sin espacios.';
// Igual que usernameProblem() del servidor (src/lib/validate.js); el servidor valida de nuevo.
function usernameProblem(s) {
  if (s.length < 3) return 'Debe tener al menos 3 caracteres.';
  if (s.length > 30) return 'No puede superar 30 caracteres.';
  if (/\s/.test(s)) return 'No puede tener espacios. Puedes usar un punto: juan.perez';
  if (!/^[a-z0-9._-]+$/.test(s)) return 'Solo se permiten letras sin tilde ni ñ, números, punto (.), guion (-) y guion bajo (_).';
  return null;
}

export async function showAuthScreen(container, { notice, onLogin }) {
  let config = { allowSelfRegister: false };
  try { config = await getConfig(); } catch (_) { /* si falla, se oculta el registro */ }
  render(container, html`<div class="auth-wrap"><section class="auth-card" aria-labelledby="authTitle">
    <h1 id="authTitle">Mesa de Ayuda TIC</h1>
    <p class="muted">Inicia sesión para registrar y seguir tus requerimientos tecnológicos.</p>
    ${notice ? html`<div class="form-error" role="alert">${notice}</div>` : ''}
    ${config.allowSelfRegister ? html`<div class="tabs" role="tablist">
      <button class="tab" role="tab" id="tabLogin" aria-selected="true" aria-controls="loginForm" data-tab="login" type="button">Iniciar sesión</button>
      <button class="tab" role="tab" id="tabRegister" aria-selected="false" aria-controls="registerForm" data-tab="register" type="button">Crear cuenta</button></div>` : ''}
    <form id="loginForm" novalidate aria-label="Iniciar sesión">
      <div class="form-error" role="alert" hidden></div>
      ${fieldHtml({ id: 'l_username', name: 'username', label: 'Usuario', required: true, autocomplete: 'username', placeholder: 'tu.usuario', maxlength: 30, nocaps: true })}
      ${fieldHtml({ id: 'l_password', name: 'password', label: 'Contraseña', type: 'password', required: true, autocomplete: 'current-password' })}
      <button class="primary" type="submit">Ingresar</button>
      ${config.allowSelfRegister ? html`<p class="hint auth-switch">¿No tienes cuenta? <button class="link-btn" type="button" data-tab="register">Créala aquí</button></p>` : ''}
    </form>
    ${config.allowSelfRegister ? html`<form id="registerForm" novalidate hidden aria-label="Crear cuenta">
      <div class="form-error" role="alert" hidden></div>
      ${fieldHtml({ id: 'r_name', name: 'name', label: 'Nombre completo', required: true, autocomplete: 'name', maxlength: 120 })}
      ${fieldHtml({ id: 'r_department', name: 'department', label: 'Área', required: true, autocomplete: 'organization-title', maxlength: 120, placeholder: 'Ej.: Contabilidad, Operaciones, Talento Humano' })}
      ${fieldHtml({ id: 'r_username', name: 'username', label: 'Nombre de usuario', required: true, autocomplete: 'username', maxlength: 30, nocaps: true, placeholder: 'ej.: juan.perez', hint: USERNAME_HINT })}
      ${fieldHtml({ id: 'r_password', name: 'password', label: 'Contraseña', type: 'password', required: true, autocomplete: 'new-password', hint: 'Mínimo 8 caracteres, con al menos una letra y un número.' })}
      ${fieldHtml({ id: 'r_password_confirm', name: 'password_confirm', label: 'Confirmar contraseña', type: 'password', required: true, autocomplete: 'new-password' })}
      ${fieldHtml({ id: 'r_accept_privacy', name: 'accept_privacy', type: 'checkbox', label: 'Autorizo el tratamiento de mis datos personales para gestionar mis solicitudes de soporte, conforme a la Ley 1581 de 2012.' })}
      <button class="primary" type="submit">Crear cuenta</button>
      <p class="hint auth-switch">¿Ya tienes cuenta? <button class="link-btn" type="button" data-tab="login">Inicia sesión</button></p>
    </form>
    <p class="hint">Las cuentas nuevas se crean como solicitante. Las cuentas del equipo TIC las crea el administrador.</p>` : html`<p class="hint">Las cuentas las crea el administrador del sistema.</p>`}
  </section></div>`);

  const login = container.querySelector('#loginForm');
  const register = container.querySelector('#registerForm');
  container.querySelectorAll('[data-tab]').forEach((tab) =>
    tab.addEventListener('click', () => {
      const isLogin = tab.dataset.tab === 'login';
      login.hidden = !isLogin;
      register.hidden = isLogin;
      container.querySelector('#tabLogin').setAttribute('aria-selected', String(isLogin));
      container.querySelector('#tabRegister').setAttribute('aria-selected', String(!isLogin));
      (isLogin ? login : register).querySelector('input').focus();
    })
  );

  const submit = (form, fn) =>
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('[type="submit"]');
      btn.disabled = true;
      clearFieldErrors(form);
      try { await fn(formData(form)); }
      catch (err) { showFormError(form, err instanceof ApiError ? err : new ApiError('Ocurrió un error inesperado.', 0)); }
      finally { btn.disabled = false; }
    });

  const doLogin = async (username, password) => {
    const r = await api('/login', { method: 'POST', body: { username: username.trim().toLowerCase(), password } });
    session.set({ token: r.token });
    onLogin(r.user);
  };

  submit(login, (d) => doLogin(d.username, d.password));
  if (register) {
    submit(register, async (d) => {
      d.username = d.username.trim().toLowerCase();
      // Revisión rápida en el navegador; el servidor valida todo de nuevo.
      const fields = {};
      if (!d.username) fields.username = 'El nombre de usuario es obligatorio.';
      else if (usernameProblem(d.username)) fields.username = usernameProblem(d.username);
      if (d.password !== d.password_confirm) fields.password_confirm = 'Las contraseñas no coinciden.';
      if (Object.keys(fields).length) throw new ApiError('Revisa los campos marcados.', 400, fields);
      await api('/register', { method: 'POST', body: d });
      await doLogin(d.username, d.password);
    });
  }
  login.querySelector('input').focus();
}
