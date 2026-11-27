// Arranque, estructura de la página (barra superior + menú por rol) y enrutador por hash (#/ruta).
import { api, session, setUnauthorizedHandler, ApiError } from './api.js';
import { html, render, roleLabel, toast, formDialog, icon, initials } from './ui.js';
import { showAuthScreen } from './views/auth.js';
import dashboard from './views/dashboard.js';
import ticketNew from './views/ticketNew.js';
import ticketList from './views/ticketList.js';
import ticketDetail from './views/ticketDetail.js';
import notifications from './views/notifications.js';
import reports from './views/reports.js';
import maintenance from './views/maintenance.js';
import adminUsers from './views/adminUsers.js';
import adminCatalog from './views/adminCatalog.js';
import adminAudit from './views/adminAudit.js';
import profile from './views/profile.js';
import help from './views/help.js';
import { getConfig } from './views/shared.js';
import { showPortal, portalRoute } from './views/portal.js';

const app = document.getElementById('app');
let user = null;

// [patrón, vista, roles permitidos (null = todos), título]
const ROUTES = [
  ['/dashboard', dashboard, null, 'Inicio'],
  ['/tickets/new', ticketNew, null, 'Nueva solicitud'],
  ['/tickets/:id', ticketDetail, null, 'Solicitud'],
  ['/tickets', ticketList, null, 'Solicitudes'],
  ['/notifications', notifications, null, 'Notificaciones'],
  ['/profile', profile, null, 'Mi perfil'],
  ['/help', help, null, 'Ayuda'],
  ['/reports', reports, ['lider', 'admin'], 'Reportes'],
  ['/maintenance', maintenance, ['tecnico', 'admin', 'lider'], 'Mantenimientos'],
  ['/admin/users', adminUsers, ['admin'], 'Usuarios'],
  ['/admin/catalog', adminCatalog, ['admin'], 'Categorías y prioridades'],
  ['/admin/audit', adminAudit, ['admin'], 'Auditoría']
];

const topbar = (right = '') => html`<header class="topbar">
  <div class="brand"><img src="img/logo-empresa.png" alt="Logo de la empresa" class="company-logo">
    <div><b>SEGURIDAD NACIONAL LTDA.</b><small>MESA DE AYUDA TIC</small></div>
    <img src="img/emblema-empresa.png" alt="" class="company-logo"></div>${right}</header>`;

/* ---------- Pantallas ---------- */
function showAuth(notice) {
  user = null;
  render(app, html`${topbar()}<main id="main"><div id="authRoot"></div></main>`);
  showAuthScreen(document.getElementById('authRoot'), { notice, onLogin: (u) => { user = u; history.replaceState(null, '', user.role === 'solicitante' ? '#/' : '#/dashboard'); start(); } });
}

function navItems() {
  const solicitante = user.role === 'solicitante';
  const items = [
    { href: '#/dashboard', label: 'Inicio', icon: 'home', match: (p) => p === '/dashboard' },
    { href: '#/tickets', label: solicitante ? 'Mis solicitudes' : 'Solicitudes', icon: 'list', match: (p) => p === '/tickets' || /^\/tickets\/\d+$/.test(p) }
  ];
  if (!solicitante) items.push({ href: '#/tickets/new', label: 'Nueva solicitud', icon: 'plus', match: (p) => p === '/tickets/new' });
  if (!solicitante) items.push({ href: '#/maintenance', label: 'Mantenimientos', icon: 'tools', match: (p) => p === '/maintenance' });
  if (['lider', 'admin'].includes(user.role)) items.push({ href: '#/reports', label: 'Reportes', icon: 'chart', match: (p) => p === '/reports' });
  if (user.role === 'admin') {
    items.push({ group: 'Administración' });
    items.push({ href: '#/admin/users', label: 'Usuarios', icon: 'users', match: (p) => p === '/admin/users' });
    items.push({ href: '#/admin/catalog', label: 'Categorías y prioridades', icon: 'tag', match: (p) => p === '/admin/catalog' });
    items.push({ href: '#/admin/audit', label: 'Auditoría', icon: 'shield', match: (p) => p === '/admin/audit' });
  }
  items.push({ group: 'Cuenta' });
  items.push({ href: '#/profile', label: 'Mi perfil', icon: 'user', match: (p) => p === '/profile' });
  items.push({ href: '#/help', label: 'Ayuda', icon: 'help', match: (p) => p === '/help' });
  return items;
}

let shellAbort = null;

// El solicitante ve un portal sencillo; el equipo TIC, la aplicación completa.
const isPortal = () => user && user.role === 'solicitante';
function start() {
  if (isPortal()) {
    if (shellAbort) shellAbort.abort();
    showPortal(app, { user, onLogout: logout, changePassword });
    portalRoute(user);
  } else {
    showShell();
  }
}

async function showShell() {
  let version = '';
  try { version = (await getConfig()).version || ''; } catch (_) { /* no es crítico */ }
  const solicitante = user.role === 'solicitante';
  render(app, html`<div class="app-shell">
    <aside class="side" aria-label="Barra lateral">
      <div class="side-brand"><img src="img/logo-empresa.png" alt=""><b>SGSST</b><span>Seguridad Nacional</span></div>
      <nav class="side-nav" id="nav" aria-label="Principal"></nav>
      <div class="side-foot"><span class="dot" id="netDot" aria-hidden="true"></span><div><b id="netText">En línea</b><small>${version ? `v${version}` : ''}</small></div></div>
    </aside>
    <div class="main-col">
      <header class="top">
        <form class="top-search" id="topSearch" role="search">${icon('search', { size: 20 })}
          <input type="search" name="q" maxlength="100" placeholder="${solicitante ? 'Buscar mis solicitudes…' : 'Buscar solicitudes…'}" aria-label="Buscar solicitudes por código o palabras clave"></form>
        <div class="top-actions">
          <a class="bell" href="#/notifications" aria-label="Notificaciones" title="Notificaciones">${icon('bell', { size: 24 })}<span class="bell-badge" id="notifBadge" hidden></span></a>
          <span class="top-divider" aria-hidden="true"></span>
          <div class="user-menu">
            <button class="user-btn" id="userBtn" type="button" aria-expanded="false" aria-controls="userMenu">
              <span class="avatar" aria-hidden="true">${initials(user.name)}</span><span class="user-name">${user.name}</span>${icon('chevron', { size: 18 })}</button>
            <div class="menu" id="userMenu" hidden>
              <div class="menu-head"><b>${user.name}</b><span>${roleLabel(user.role)}</span></div>
              <a href="#/profile">${icon('user', { size: 18 })}Mi perfil</a>
              <button type="button" id="pwdBtn">${icon('key', { size: 18 })}Cambiar contraseña</button>
              <button type="button" id="logoutBtn" class="menu-danger">${icon('logout', { size: 18 })}Cerrar sesión</button>
            </div></div>
        </div>
      </header>
      <main id="main" class="content" tabindex="-1"></main>
    </div></div>`);

  // Los escuchas globales se reinician en cada inicio de sesión para no acumularse.
  if (shellAbort) shellAbort.abort();
  shellAbort = new AbortController();
  const { signal } = shellAbort;
  const $ = (id) => document.getElementById(id);
  const btn = $('userBtn');
  const menu = $('userMenu');
  const closeMenu = (focus) => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); if (focus) btn.focus(); };
  btn.addEventListener('click', (e) => { e.stopPropagation(); const open = menu.hidden; menu.hidden = !open; btn.setAttribute('aria-expanded', String(open)); });
  menu.addEventListener('click', (e) => { if (e.target.closest('a,button')) closeMenu(false); });
  document.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target)) closeMenu(false); }, { signal });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) closeMenu(true); }, { signal });
  $('logoutBtn').addEventListener('click', logout);
  $('pwdBtn').addEventListener('click', changePassword);
  $('topSearch').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = e.target.elements.q.value.trim();
    const next = q ? `#/tickets?q=${encodeURIComponent(q)}` : '#/tickets';
    if (location.hash === next) route(); else location.hash = next;
  });
  const net = (online) => { $('netDot').classList.toggle('off', !online); $('netText').textContent = online ? 'En línea' : 'Sin conexión'; };
  net(navigator.onLine);
  window.addEventListener('online', () => net(true), { signal });
  window.addEventListener('offline', () => net(false), { signal });
  route();
}

async function logout() {
  try { await api('/logout', { method: 'POST' }); } catch (_) { /* aun así se cierra localmente */ }
  session.clear();
  location.hash = '';
  showAuth();
}

async function changePassword() {
  const ok = await formDialog({
    title: 'Cambiar contraseña', submitLabel: 'Actualizar',
    intro: 'Al cambiarla se cerrarán tus sesiones en otros dispositivos.',
    fields: [
      { name: 'current_password', label: 'Contraseña actual', type: 'password', required: true, autocomplete: 'current-password' },
      { name: 'new_password', label: 'Contraseña nueva', type: 'password', required: true, autocomplete: 'new-password', hint: 'Mínimo 8 caracteres, con al menos una letra y un número.' }
    ],
    onSubmit: (d) => api('/me/password', { method: 'POST', body: d })
  });
  if (ok) toast('Contraseña actualizada.');
}

/* ---------- Enrutador ---------- */
function parseHash() {
  const h = location.hash.replace(/^#/, '') || '/dashboard';
  const [path, qs = ''] = h.split('?');
  return { path, query: new URLSearchParams(qs) };
}

function matchRoute(path) {
  for (const [pattern, view, roles, title] of ROUTES) {
    const re = new RegExp(`^${pattern.replace(':id', '(\\d+)')}$`);
    const m = re.exec(path);
    if (m) return { view, roles, title, params: pattern.includes(':id') ? { id: m[1] } : {} };
  }
  return null;
}

let navToken = 0;
async function route() {
  if (!user) return;
  if (isPortal()) return portalRoute(user);
  const token = ++navToken;
  const { path, query } = parseHash();
  const main = document.getElementById('main');
  const found = matchRoute(path);
  if (!found) { location.hash = '#/dashboard'; return; }

  const nav = document.getElementById('nav');
  render(nav, html`${navItems().map((i) => i.group ? html`<h3>${i.group}</h3>`
    : html`<a href="${i.href}"${i.match(path) ? html` aria-current="page"` : ''}>${icon(i.icon, { size: 20 })}<span>${i.label}</span></a>`)}`);
  refreshBadge();
  document.title = `${found.title} | Mesa de Ayuda TIC`;

  // Cada navegación usa un contenedor nuevo: si una vista lenta termina tarde, escribe en uno ya descartado.
  const holder = document.createElement('div');
  main.replaceChildren(holder);
  main.scrollTop = 0;
  window.scrollTo(0, 0);

  if (found.roles && !found.roles.includes(user.role)) {
    render(holder, html`<div class="panel error-panel"><h1>Sin acceso</h1><p>Tu rol no tiene permiso para ver esta sección.</p><a href="#/dashboard">Volver al inicio</a></div>`);
    return;
  }
  render(holder, html`<div class="loading" role="status">Cargando…</div>`);
  const ctx = {
    el: holder, user, params: found.params, query,
    navigate: (p) => { location.hash = `#${p}`; },
    setQuery: (obj) => { const q = new URLSearchParams(obj).toString(); const next = `#${path}${q ? `?${q}` : ''}`; if (location.hash === next) route(); else location.hash = next; },
    refreshBadge, changePassword
  };
  try {
    await found.view(ctx);
    if (token === navToken) main.focus({ preventScroll: true });
  } catch (err) {
    if (token !== navToken || (err instanceof ApiError && err.status === 401)) return; // la sesión caducó: ya se muestra el login
    console.error(err);
    render(holder, html`<div class="panel error-panel" role="alert"><h1>No pudimos cargar esta sección</h1>
      <p>${err instanceof ApiError ? err.message : 'Ocurrió un error inesperado.'}</p>
      <div class="btn-row"><button class="primary" id="retry" type="button">Reintentar</button><a href="#/dashboard">Ir al inicio</a></div></div>`);
    holder.querySelector('#retry').addEventListener('click', route);
  }
}

async function refreshBadge() {
  const badge = document.getElementById('notifBadge');
  if (!badge || !user) return;
  try {
    const { unread } = await api('/notifications/unread-count');
    const b = document.getElementById('notifBadge');
    if (!b) return;
    b.hidden = !unread;
    b.textContent = unread > 99 ? '99+' : String(unread);
    b.setAttribute('aria-label', `${unread} sin leer`);
    document.querySelector('.bell').setAttribute('aria-label', unread ? `Notificaciones: ${unread} sin leer` : 'Notificaciones');
  } catch (_) { /* el contador no es crítico */ }
}

/* ---------- Arranque ---------- */
setUnauthorizedHandler((msg) => { session.clear(); showAuth(msg || 'Tu sesión terminó. Inicia sesión nuevamente.'); });
window.addEventListener('hashchange', route);
setInterval(() => { if (user && document.visibilityState === 'visible') refreshBadge(); }, 60000);

(async function boot() {
  const s = session.get();
  if (!(s && s.token)) return showAuth();
  try {
    user = (await api('/me')).user;
    start();
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return; // el manejador ya mostró el inicio de sesión
    render(app, html`${topbar()}<main id="main"><div class="auth-wrap"><div class="auth-card"><h1>No hay conexión</h1>
      <p class="muted">${err.message}</p><button class="primary" id="retryBoot" type="button">Reintentar</button></div></div></main>`);
    document.getElementById('retryBoot').addEventListener('click', boot);
  }
})();
