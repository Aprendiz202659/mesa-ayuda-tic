'use strict';
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
let sqliteOk = true;
try { require('node:sqlite'); } catch (_) { sqliteOk = false; }
const { setup } = sqliteOk ? require('../testing/sqlite-helpers') : {};
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(100, 1)]).toString('base64');

describe('Mesa de Ayuda TIC - API', { skip: !sqliteOk && 'requiere Node >= 22.5 (node:sqlite)' }, () => {
  let t, ids = {}, tok = {};
  before(async () => {
    t = await setup();
    ids.sol = await t.addUser({ name: 'Sol Uno', email: 'sol1@x.co' });
    ids.sol2 = await t.addUser({ name: 'Sol Dos', email: 'sol2@x.co' });
    ids.tec = await t.addUser({ name: 'Tec Uno', email: 'tec1@x.co', role: 'tecnico' });
    ids.tec2 = await t.addUser({ name: 'Tec Dos', email: 'tec2@x.co', role: 'tecnico' });
    ids.adm = await t.addUser({ name: 'Admin', email: 'adm@x.co', role: 'admin' });
    ids.lid = await t.addUser({ name: 'Lider', email: 'lid@x.co', role: 'lider' });
    for (const [k, e] of Object.entries({ sol: 'sol1@x.co', sol2: 'sol2@x.co', tec: 'tec1@x.co', tec2: 'tec2@x.co', adm: 'adm@x.co', lid: 'lid@x.co' })) tok[k] = await t.login(e);
  });
  after(() => t.close());

  describe('Autenticación (RF-001, RF-029)', () => {
    test('registro con nombre, área, usuario y contraseña; valida privacidad y duplicados', async () => {
      const base = { name: 'Nuevo Usuario', department: 'Contabilidad', username: 'nuevo.usuario', password: 'Segura123', accept_privacy: true };
      let r = await t.api('POST', '/api/register', { body: { ...base, password: 'corta' } });
      assert.equal(r.status, 400); assert.ok(r.body.fields.password);
      r = await t.api('POST', '/api/register', { body: { ...base, accept_privacy: false } });
      assert.equal(r.status, 400); assert.ok(r.body.fields.accept_privacy);
      r = await t.api('POST', '/api/register', { body: { ...base, department: '' } });
      assert.equal(r.status, 400); assert.ok(r.body.fields.department);
      r = await t.api('POST', '/api/register', { body: { ...base, username: '' } });
      assert.equal(r.status, 400); assert.ok(r.body.fields.username);
      r = await t.api('POST', '/api/register', { body: { ...base, password_confirm: 'Otra12345' } });
      assert.equal(r.status, 400); assert.ok(r.body.fields.password_confirm);
      r = await t.api('POST', '/api/register', { body: { ...base, password_confirm: base.password } });
      assert.equal(r.status, 201);
      r = await t.api('POST', '/api/register', { body: { ...base, username: 'NUEVO.Usuario' } });
      assert.equal(r.status, 409); assert.ok(r.body.fields.username);
      const [rows] = await t.db.query("SELECT role, department, email, privacy_accepted_at FROM users WHERE username='nuevo.usuario'");
      assert.equal(rows[0].role, 'solicitante'); assert.equal(rows[0].department, 'Contabilidad');
      assert.equal(rows[0].email, null); assert.ok(rows[0].privacy_accepted_at);
      const login = await t.api('POST', '/api/login', { body: { username: '  Nuevo.Usuario ', password: 'Segura123' } });
      assert.equal(login.status, 200); assert.equal(login.body.user.username, 'nuevo.usuario');
    });
    test('nombre de usuario con espacios, tildes o símbolos se rechaza', async () => {
      for (const username of ['ju', 'juan perez', 'josé', 'juan@empresa', 'a'.repeat(31), '<script>']) {
        const r = await t.api('POST', '/api/register', { body: { name: 'Prueba Usuario', department: 'TIC', username, password: 'Segura123', accept_privacy: true } });
        assert.equal(r.status, 400, username); assert.ok(r.body.fields.username, username);
      }
    });
    test('el registro no permite elegir rol', async () => {
      const r = await t.api('POST', '/api/register', { body: { name: 'Intruso Admin', department: 'TIC', username: 'intruso', password: 'Segura123', accept_privacy: true, role: 'admin' } });
      assert.equal(r.status, 201);
      const [rows] = await t.db.query("SELECT role FROM users WHERE username='intruso'");
      assert.equal(rows[0].role, 'solicitante');
    });
    test('registro deshabilitado responde 403', async () => {
      const t2 = await setup({ allowSelfRegister: false });
      try {
        const r = await t2.api('POST', '/api/register', { body: { name: 'Alguien Más', department: 'TIC', username: 'alguien', password: 'Segura123', accept_privacy: true } });
        assert.equal(r.status, 403);
      } finally { await t2.close(); }
    });
    test('mensaje de credenciales inválidas no revela qué falló', async () => {
      const a = await t.api('POST', '/api/login', { body: { username: 'sol1', password: 'Incorrecta1' } });
      const b = await t.api('POST', '/api/login', { body: { username: 'noexiste', password: 'Incorrecta1' } });
      assert.equal(a.status, 401); assert.equal(b.status, 401);
      assert.equal(a.body.error, b.body.error);
    });
    test('REGRESIÓN: contraseña no-string ya no tumba el servidor', async () => {
      for (const body of [{ username: 'sol1', password: 12345 }, { username: 'sol1', password: { a: 1 } }, { username: ['x'], password: 'a' }, { email: 'sol1@x.co', password: 'Clave1234' }]) {
        const r = await t.api('POST', '/api/login', { body });
        assert.equal(r.status, 400);
      }
      assert.equal((await t.api('GET', '/api/health')).status, 200);
    });
    test('config pública para la pantalla de inicio', async () => {
      const r = await t.api('GET', '/api/config');
      assert.equal(r.status, 200);
      assert.equal(typeof r.body.allowSelfRegister, 'boolean');
      assert.ok(r.body.uploadExtensions.includes('pdf') && !r.body.uploadExtensions.includes('exe'));
    });
    test('config pública incluye contacto de soporte y versión', async () => {
      const r = await t.api('GET', '/api/config');
      assert.equal(typeof r.body.supportPhone, 'string'); assert.equal(typeof r.body.supportEmail, 'string');
      assert.match(r.body.version, /^\d+\.\d+\.\d+$/);
    });
    test('JSON malformado responde 400 en JSON', async () => {
      const r = await t.api('POST', '/api/login', { rawBody: '{"username":' });
      assert.equal(r.status, 400); assert.ok(r.body.error);
    });
    test('bloqueo tras 5 intentos fallidos', async () => {
      await t.addUser({ name: 'Victima', email: 'victima@x.co' });
      let last;
      for (let i = 0; i < 6; i++) last = await t.api('POST', '/api/login', { body: { username: 'victima', password: 'Mala12345' } });
      assert.equal(last.status, 429); assert.ok(last.headers.get('retry-after'));
      const ok = await t.api('POST', '/api/login', { body: { username: 'victima', password: 'Clave1234' } });
      assert.equal(ok.status, 429);
    });
    test('cuenta desactivada: 403 solo con contraseña correcta', async () => {
      await t.addUser({ name: 'Inactivo', email: 'inactivo@x.co', active: 0 });
      const bad = await t.api('POST', '/api/login', { body: { username: 'inactivo', password: 'Mala12345' } });
      assert.equal(bad.status, 401);
      const good = await t.api('POST', '/api/login', { body: { username: 'inactivo', password: 'Clave1234' } });
      assert.equal(good.status, 403);
    });
    test('logout invalida el token en el servidor', async () => {
      await t.addUser({ name: 'Temporal', email: 'temp@x.co' });
      const token = await t.login('temp@x.co');
      assert.equal((await t.api('GET', '/api/me', { token })).status, 200);
      assert.equal((await t.api('POST', '/api/logout', { token })).status, 200);
      assert.equal((await t.api('GET', '/api/me', { token })).status, 401);
    });
    test('token ausente o falso -> 401', async () => {
      assert.equal((await t.api('GET', '/api/tickets')).status, 401);
      assert.equal((await t.api('GET', '/api/tickets', { token: 'abc.def.ghi' })).status, 401);
    });
    test('cambio de contraseña valida la actual y cierra otras sesiones', async () => {
      await t.addUser({ name: 'Cambia Clave', email: 'cambia@x.co' });
      const a = await t.login('cambia@x.co'); const b = await t.login('cambia@x.co');
      let r = await t.api('POST', '/api/me/password', { token: a, body: { current_password: 'Mala12345', new_password: 'Nueva12345' } });
      assert.equal(r.status, 400);
      r = await t.api('POST', '/api/me/password', { token: a, body: { current_password: 'Clave1234', new_password: 'Nueva12345' } });
      assert.equal(r.status, 200);
      assert.equal((await t.api('GET', '/api/me', { token: a })).status, 200);
      assert.equal((await t.api('GET', '/api/me', { token: b })).status, 401);
      await t.login('cambia@x.co', 'Nueva12345');
    });
  });

  describe('Creación y validación de tickets (RF-004, 005, 008, 026, 027)', () => {
    test('campos obligatorios y categorías inconsistentes', async () => {
      let r = await t.api('POST', '/api/tickets', { token: tok.sol, body: {} });
      assert.equal(r.status, 400); assert.ok(r.body.fields.title && r.body.fields.description && r.body.fields.category_id);
      const { cat } = await t.catalog(tok.sol);
      const otra = (await t.catalog(tok.sol));
      void otra;
      const c2 = (await t.api('GET', '/api/catalog', { token: tok.sol })).body.categories[1];
      r = await t.api('POST', '/api/tickets', { token: tok.sol, body: { title: 'Título válido', description: 'Descripción válida larga', category_id: cat.id, subcategory_id: c2.children[0].id } });
      assert.equal(r.status, 400); assert.ok(r.body.fields.subcategory_id);
    });
    test('código único con formato y evento "creado"; el personal es notificado', async () => {
      const a = await t.newTicket(tok.sol); const b = await t.newTicket(tok.sol);
      assert.equal(a.status, 201);
      assert.match(a.body.code, /^TIC-\d{6}$/); assert.notEqual(a.body.code, b.body.code);
      const d = await t.api('GET', `/api/tickets/${a.body.id}`, { token: tok.sol });
      assert.equal(d.body.events[0].type, 'creado');
      const [n] = await t.db.query('SELECT COUNT(*) AS n FROM notifications WHERE ticket_id=? AND user_id IN (?,?)', [a.body.id, ids.tec, ids.adm]);
      assert.equal(n[0].n, 2);
    });
    test('prioridad sugerida según impacto y urgencia', async () => {
      const cases = [['Bajo', 'Baja', 'Baja'], ['Medio', 'Media', 'Media'], ['Alto', 'Media', 'Alta'], ['Alto', 'Alta', 'Crítica']];
      for (const [impact, urgency, expected] of cases) {
        const r = await t.newTicket(tok.sol, { impact, urgency });
        assert.equal(r.body.priority, expected, `${impact}/${urgency}`);
      }
    });
    test('el solicitante no puede fijar la prioridad directamente', async () => {
      const r = await t.newTicket(tok.sol, { impact: 'Bajo', urgency: 'Baja', priority_id: 4 });
      assert.equal(r.body.priority, 'Baja');
    });
  });

  describe('Visibilidad por rol (RF-002, RF-010, RN-009)', () => {
    let tk;
    before(async () => { tk = (await t.newTicket(tok.sol2, { title: 'Ticket privado de Sol2' })).body; });
    test('solicitante no ve tickets ajenos (404, no 403)', async () => {
      assert.equal((await t.api('GET', `/api/tickets/${tk.id}`, { token: tok.sol })).status, 404);
      const list = await t.api('GET', '/api/tickets?pageSize=100', { token: tok.sol });
      assert.ok(list.body.items.every((x) => x.user_id === ids.sol));
    });
    test('técnico ve la cola sin asignar pero no lo asignado a otro', async () => {
      assert.equal((await t.api('GET', `/api/tickets/${tk.id}`, { token: tok.tec })).status, 200);
      await t.api('POST', `/api/tickets/${tk.id}/assign`, { token: tok.adm, body: { technician_id: ids.tec2 } });
      assert.equal((await t.api('GET', `/api/tickets/${tk.id}`, { token: tok.tec })).status, 404);
      assert.equal((await t.api('GET', `/api/tickets/${tk.id}`, { token: tok.tec2 })).status, 200);
    });
    test('el LISTADO del técnico excluye lo asignado a otros y los conteos coinciden', async () => {
      const tk2 = (await t.newTicket(tok.sol, { title: 'Asignado exclusivamente a Tec Dos' })).body;
      await t.api('POST', `/api/tickets/${tk2.id}/assign`, { token: tok.adm, body: { technician_id: ids.tec2 } });
      const list = (await t.api('GET', '/api/tickets?pageSize=100', { token: tok.tec })).body;
      assert.ok(list.items.length > 0);
      assert.ok(list.items.every((x) => x.technician_id === ids.tec || x.technician_id === null || x.user_id === ids.tec),
        'el técnico no debe ver tickets asignados a otro técnico');
      assert.ok(!list.items.some((x) => x.id === tk2.id));
      assert.equal((await t.api('GET', '/api/tickets?q=Exclusivamente', { token: tok.tec })).body.total, 0);
      assert.equal((await t.api('GET', '/api/tickets?q=Exclusivamente', { token: tok.tec2 })).body.total, 1);
      const stats = (await t.api('GET', '/api/stats', { token: tok.tec })).body;
      assert.equal(stats.total, list.total);
    });
    test('líder y admin ven todo; líder no puede gestionar', async () => {
      assert.equal((await t.api('GET', `/api/tickets/${tk.id}`, { token: tok.lid })).status, 200);
      assert.equal((await t.api('GET', `/api/tickets/${tk.id}`, { token: tok.adm })).status, 200);
      const r = await t.api('PATCH', `/api/tickets/${tk.id}`, { token: tok.lid, body: { status: 'En proceso' } });
      assert.equal(r.status, 403);
    });
    test('solicitante no puede gestionar ni asignar', async () => {
      const mine = (await t.newTicket(tok.sol)).body;
      assert.equal((await t.api('PATCH', `/api/tickets/${mine.id}`, { token: tok.sol, body: { status: 'Cerrado', solution: 'x' } })).status, 403);
      assert.equal((await t.api('POST', `/api/tickets/${mine.id}/assign`, { token: tok.sol, body: { technician_id: ids.tec } })).status, 403);
    });
  });

  describe('Flujo de atención (RF-009, 011, 013, 014, 015, 019, RN-005, RN-006)', () => {
    let tk;
    before(async () => { tk = (await t.newTicket(tok.sol, { title: 'Flujo completo de prueba' })).body; });
    test('técnico toma el caso al cambiar el estado (auto-asignación)', async () => {
      const r = await t.api('PATCH', `/api/tickets/${tk.id}`, { token: tok.tec, body: { status: 'En proceso' } });
      assert.equal(r.status, 200);
      const d = (await t.api('GET', `/api/tickets/${tk.id}`, { token: tok.tec })).body;
      assert.equal(d.ticket.status, 'En proceso'); assert.equal(d.ticket.technician_id, ids.tec); assert.ok(d.ticket.assigned_at);
      assert.deepEqual(d.events.map((e) => e.type), ['creado', 'asignacion', 'estado']);
    });
    test('estado fuera de la lista se rechaza sin tumbar el servidor', async () => {
      for (const status of ['Inventado', 'Nuevo', 'Reabierto', 5, {}]) {
        const r = await t.api('PATCH', `/api/tickets/${tk.id}`, { token: tok.tec, body: { status } });
        assert.equal(r.status, 400, String(status));
      }
      assert.equal((await t.api('GET', '/api/health')).status, 200);
    });
    test('RN-006: no se resuelve ni cierra sin solución', async () => {
      for (const status of ['Resuelto', 'Cerrado']) {
        const r = await t.api('PATCH', `/api/tickets/${tk.id}`, { token: tok.tec, body: { status } });
        assert.equal(r.status, 400); assert.ok(r.body.fields.solution);
      }
    });
    test('REGRESIÓN: solución de 3000 caracteres funciona y notifica truncado', async () => {
      const solution = ('Se reinició el router y se reconfiguró el puerto. '.repeat(60).slice(0, 2999) + '.');
      const r = await t.api('PATCH', `/api/tickets/${tk.id}`, { token: tok.tec, body: { status: 'Resuelto', solution } });
      assert.equal(r.status, 200);
      const d = (await t.api('GET', `/api/tickets/${tk.id}`, { token: tok.tec })).body;
      assert.equal(d.ticket.solution.length, 3000); assert.ok(d.ticket.resolved_at);
      const [n] = await t.db.query("SELECT message FROM notifications WHERE user_id=? AND ticket_id=? AND message LIKE '%Resuelto%'", [ids.sol, tk.id]);
      assert.ok(n.length === 1 && n[0].message.length <= 500);
    });
    test('resolved_at no se reinicia al volver a guardar y se limpia al reabrir (corrige bug v1)', async () => {
      const before = (await t.api('GET', `/api/tickets/${tk.id}`, { token: tok.tec })).body.ticket.resolved_at;
      await t.api('PATCH', `/api/tickets/${tk.id}`, { token: tok.tec, body: { solution: 'Solución ajustada tras revisión.' } });
      const after = (await t.api('GET', `/api/tickets/${tk.id}`, { token: tok.tec })).body.ticket.resolved_at;
      assert.equal(String(after), String(before));
    });
    test('cierre registra fecha y responsable; luego no admite cambios (409)', async () => {
      assert.equal((await t.api('PATCH', `/api/tickets/${tk.id}`, { token: tok.tec, body: { status: 'Cerrado' } })).status, 200);
      const d = (await t.api('GET', `/api/tickets/${tk.id}`, { token: tok.tec })).body;
      assert.ok(d.ticket.closed_at); assert.equal(d.ticket.closed_by, ids.tec);
      assert.equal((await t.api('PATCH', `/api/tickets/${tk.id}`, { token: tok.tec, body: { status: 'En proceso' } })).status, 409);
      assert.equal(d.can.manage, false);
    });
    test('RF-015: reabrir exige motivo; solo quien corresponde', async () => {
      assert.equal((await t.api('POST', `/api/tickets/${tk.id}/reopen`, { token: tok.sol, body: { reason: 'corto' } })).status, 400);
      assert.equal((await t.api('POST', `/api/tickets/${tk.id}/reopen`, { token: tok.sol2, body: { reason: 'Quiero reabrir este caso ajeno' } })).status, 404);
      const r = await t.api('POST', `/api/tickets/${tk.id}/reopen`, { token: tok.sol, body: { reason: 'El problema volvió a ocurrir hoy.' } });
      assert.equal(r.status, 200);
      const d = (await t.api('GET', `/api/tickets/${tk.id}`, { token: tok.sol })).body;
      assert.equal(d.ticket.status, 'Reabierto'); assert.equal(d.ticket.reopen_count, 1);
      assert.equal(d.ticket.resolved_at, null); assert.equal(d.ticket.closed_at, null);
      const ev = d.events.find((e) => e.type === 'reapertura');
      assert.equal(ev.detail, 'El problema volvió a ocurrir hoy.'); assert.equal(ev.author, 'Sol Uno');
    });
    test('un ticket abierto no se puede reabrir', async () => {
      assert.equal((await t.api('POST', `/api/tickets/${tk.id}/reopen`, { token: tok.sol, body: { reason: 'Ya está reabierto el caso' } })).status, 403);
    });
    test('cambio de prioridad queda en el historial', async () => {
      const prios = (await t.catalog(tok.tec)).priorities;
      const r = await t.api('PATCH', `/api/tickets/${tk.id}`, { token: tok.tec, body: { priority_id: prios[3].id } });
      assert.equal(r.status, 200);
      const d = (await t.api('GET', `/api/tickets/${tk.id}`, { token: tok.tec })).body;
      assert.ok(d.events.some((e) => e.type === 'prioridad' && e.to_value === 'Crítica'));
      assert.equal((await t.api('PATCH', `/api/tickets/${tk.id}`, { token: tok.tec, body: { priority_id: 9999 } })).status, 400);
    });
  });

  describe('Asignación (RF-009, RN-007)', () => {
    test('admin asigna, Nuevo pasa a Asignado y se notifica', async () => {
      const tk = (await t.newTicket(tok.sol)).body;
      const r = await t.api('POST', `/api/tickets/${tk.id}/assign`, { token: tok.adm, body: { technician_id: ids.tec } });
      assert.equal(r.status, 200);
      const d = (await t.api('GET', `/api/tickets/${tk.id}`, { token: tok.adm })).body;
      assert.equal(d.ticket.status, 'Asignado'); assert.ok(d.ticket.assigned_at);
      const [n] = await t.db.query("SELECT COUNT(*) AS n FROM notifications WHERE ticket_id=? AND message LIKE 'Se te asignó%' AND user_id=?", [tk.id, ids.tec]);
      assert.equal(n[0].n, 1);
    });
    test('técnico solo puede tomar casos libres, no asignar a otros ni quitar casos', async () => {
      const tk = (await t.newTicket(tok.sol)).body;
      assert.equal((await t.api('POST', `/api/tickets/${tk.id}/assign`, { token: tok.tec, body: { technician_id: ids.tec2 } })).status, 403);
      assert.equal((await t.api('POST', `/api/tickets/${tk.id}/assign`, { token: tok.tec, body: { technician_id: ids.tec } })).status, 200);
      assert.equal((await t.api('POST', `/api/tickets/${tk.id}/assign`, { token: tok.tec2, body: { technician_id: ids.tec2 } })).status, 404);
    });
    test('no se asigna a un solicitante ni a un usuario inexistente', async () => {
      const tk = (await t.newTicket(tok.sol)).body;
      for (const technician_id of [ids.sol, 99999, 'abc']) {
        assert.equal((await t.api('POST', `/api/tickets/${tk.id}/assign`, { token: tok.adm, body: { technician_id } })).status, 400);
      }
    });
    test('REGRESIÓN: técnico inexistente en PATCH ya no genera error 500', async () => {
      const tk = (await t.newTicket(tok.sol)).body;
      const r = await t.api('PATCH', `/api/tickets/${tk.id}`, { token: tok.adm, body: { technician_id: 99999, status: 'En proceso' } });
      assert.ok(r.status < 500);
    });
    test('reasignación notifica al técnico anterior', async () => {
      const tk = (await t.newTicket(tok.sol)).body;
      await t.api('POST', `/api/tickets/${tk.id}/assign`, { token: tok.adm, body: { technician_id: ids.tec } });
      await t.api('POST', `/api/tickets/${tk.id}/assign`, { token: tok.lid, body: { technician_id: ids.tec2 } });
      const [n] = await t.db.query("SELECT COUNT(*) AS n FROM notifications WHERE ticket_id=? AND user_id=? AND message LIKE '%reasignado%'", [tk.id, ids.tec]);
      assert.equal(n[0].n, 1);
    });
  });

  describe('Comentarios y notas internas (RF-012)', () => {
    let tk;
    before(async () => { tk = (await t.newTicket(tok.sol, { title: 'Ticket para comentarios' })).body; await t.api('POST', `/api/tickets/${tk.id}/assign`, { token: tok.adm, body: { technician_id: ids.tec } }); });
    test('comentario con autor y fecha; nota interna oculta al solicitante', async () => {
      assert.equal((await t.api('POST', `/api/tickets/${tk.id}/comments`, { token: tok.tec, body: { message: 'Visible para todos' } })).status, 201);
      assert.equal((await t.api('POST', `/api/tickets/${tk.id}/comments`, { token: tok.tec, body: { message: 'Solo equipo TIC', is_internal: true } })).status, 201);
      const asSol = (await t.api('GET', `/api/tickets/${tk.id}`, { token: tok.sol })).body.events.filter((e) => e.type === 'comentario');
      assert.deepEqual(asSol.map((e) => e.detail), ['Visible para todos']);
      assert.ok(asSol[0].author && asSol[0].created_at);
      const asTec = (await t.api('GET', `/api/tickets/${tk.id}`, { token: tok.tec })).body.events.filter((e) => e.type === 'comentario');
      assert.equal(asTec.length, 2);
    });
    test('el solicitante no puede crear notas internas', async () => {
      assert.equal((await t.api('POST', `/api/tickets/${tk.id}/comments`, { token: tok.sol, body: { message: 'x', is_internal: true } })).status, 403);
    });
    test('si el caso esperaba al usuario y este responde, vuelve a "En proceso"', async () => {
      await t.api('PATCH', `/api/tickets/${tk.id}`, { token: tok.tec, body: { status: 'En espera del usuario' } });
      await t.api('POST', `/api/tickets/${tk.id}/comments`, { token: tok.sol, body: { message: 'Aquí está la información pedida' } });
      assert.equal((await t.api('GET', `/api/tickets/${tk.id}`, { token: tok.sol })).body.ticket.status, 'En proceso');
    });
    test('comentario vacío o enorme se rechaza', async () => {
      assert.equal((await t.api('POST', `/api/tickets/${tk.id}/comments`, { token: tok.sol, body: { message: '   ' } })).status, 400);
      assert.equal((await t.api('POST', `/api/tickets/${tk.id}/comments`, { token: tok.sol, body: { message: 'a'.repeat(2001) } })).status, 400);
    });
  });

  describe('Adjuntos (RF-006, RN-010)', () => {
    let tk;
    before(async () => { tk = (await t.newTicket(tok.sol, { title: 'Ticket con adjuntos' })).body; });
    test('sube y descarga una imagen válida', async () => {
      const r = await t.api('POST', `/api/tickets/${tk.id}/attachments`, { token: tok.sol, body: { filename: 'captura.png', data: png } });
      assert.equal(r.status, 201);
      const d = (await t.api('GET', `/api/tickets/${tk.id}`, { token: tok.tec })).body;
      assert.equal(d.attachments[0].original_name, 'captura.png');
      const f = await fetch(`${t.base}/api/attachments/${r.body.id}/download`, { headers: { Authorization: `Bearer ${tok.tec}` } });
      assert.equal(f.status, 200); assert.equal(f.headers.get('content-type'), 'image/png');
      assert.match(f.headers.get('content-disposition'), /^attachment/);
      assert.equal(Buffer.from(await f.arrayBuffer()).toString('base64'), png);
    });
    test('rechaza extensiones peligrosas y contenido que no coincide', async () => {
      for (const filename of ['virus.exe', 'pagina.html', 'script.js', 'sin_extension']) {
        assert.equal((await t.api('POST', `/api/tickets/${tk.id}/attachments`, { token: tok.sol, body: { filename, data: png } })).status, 400, filename);
      }
      const fake = Buffer.from('MZ-ejecutable-disfrazado').toString('base64');
      assert.equal((await t.api('POST', `/api/tickets/${tk.id}/attachments`, { token: tok.sol, body: { filename: 'foto.png', data: fake } })).status, 400);
    });
    test('el nombre no permite escapar de la carpeta', async () => {
      const r = await t.api('POST', `/api/tickets/${tk.id}/attachments`, { token: tok.sol, body: { filename: '../../etc/pasa.png', data: png } });
      assert.equal(r.status, 201);
      const [rows] = await t.db.query('SELECT original_name, stored_name FROM attachments WHERE id=?', [r.body.id]);
      assert.equal(rows[0].original_name, 'pasa.png'); assert.match(rows[0].stored_name, /^[0-9a-f-]{36}\.png$/);
    });
    test('rechaza archivos por encima del límite', async () => {
      const big = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(1.2 * 1024 * 1024, 1)]).toString('base64');
      assert.equal((await t.api('POST', `/api/tickets/${tk.id}/attachments`, { token: tok.sol, body: { filename: 'grande.png', data: big } })).status, 413);
    });
    test('un solicitante ajeno no puede descargar (404)', async () => {
      const [rows] = await t.db.query('SELECT id FROM attachments WHERE ticket_id=? LIMIT 1', [tk.id]);
      const f = await fetch(`${t.base}/api/attachments/${rows[0].id}/download`, { headers: { Authorization: `Bearer ${tok.sol2}` } });
      assert.equal(f.status, 404);
    });
    test('máximo de adjuntos por ticket', async () => {
      let last;
      for (let i = 0; i < 6; i++) last = await t.api('POST', `/api/tickets/${tk.id}/attachments`, { token: tok.sol, body: { filename: `n${i}.png`, data: png } });
      assert.equal(last.status, 409);
    });
  });

  describe('Búsqueda, filtros y paginación (RF-017, RF-018)', () => {
    test('búsqueda por código, texto, estado, técnico y fechas', async () => {
      const a = (await t.newTicket(tok.adm, { title: 'Impresora del tercer piso atascada' })).body;
      const byCode = await t.api('GET', `/api/tickets?q=${a.code}`, { token: tok.adm });
      assert.equal(byCode.body.total, 1);
      assert.equal((await t.api('GET', '/api/tickets?q=tercer%20piso', { token: tok.adm })).body.total, 1);
      const nuevos = await t.api('GET', '/api/tickets?status=Nuevo&pageSize=100', { token: tok.adm });
      assert.ok(nuevos.body.items.every((x) => x.status === 'Nuevo'));
      const libres = await t.api('GET', '/api/tickets?technician_id=none&pageSize=100', { token: tok.adm });
      assert.ok(libres.body.items.every((x) => x.technician_id === null));
      assert.equal((await t.api('GET', '/api/tickets?from=2099-01-01', { token: tok.adm })).body.total, 0);
      assert.equal((await t.api('GET', '/api/tickets?from=2099-01-01', { token: tok.adm })).status, 200);
      assert.equal((await t.api('GET', '/api/tickets?to=2000-01-01', { token: tok.adm })).body.total, 0);
      assert.ok((await t.api('GET', '/api/tickets?from=2020-01-01', { token: tok.adm })).body.total > 0);
      assert.equal((await t.api('GET', '/api/tickets?from=no-es-fecha', { token: tok.adm })).status, 400);
    });
    test('paginación con total y tamaño de página acotado', async () => {
      const p1 = await t.api('GET', '/api/tickets?page=1&pageSize=5', { token: tok.adm });
      assert.equal(p1.body.items.length, 5); assert.ok(p1.body.total > 5);
      const p2 = await t.api('GET', '/api/tickets?page=2&pageSize=5', { token: tok.adm });
      assert.notEqual(p1.body.items[0].id, p2.body.items[0].id);
      assert.equal((await t.api('GET', '/api/tickets?pageSize=100000', { token: tok.adm })).body.pageSize, 100);
    });
    test('los filtros nunca amplían la visibilidad del solicitante', async () => {
      const r = await t.api('GET', '/api/tickets?requester=Sol&technician_id=none&pageSize=100', { token: tok.sol });
      assert.ok(r.body.items.every((x) => x.user_id === ids.sol));
    });
    test('una búsqueda con inyección SQL no rompe nada', async () => {
      const r = await t.api('GET', `/api/tickets?q=${encodeURIComponent("'; DROP TABLE tickets; --")}`, { token: tok.adm });
      assert.equal(r.status, 200);
      assert.ok((await t.api('GET', '/api/tickets', { token: tok.adm })).body.total > 0);
    });
  });

  describe('Administración (RF-003, RF-024, RF-025)', () => {
    test('solo el admin gestiona usuarios', async () => {
      for (const k of ['sol', 'tec', 'lid']) assert.equal((await t.api('GET', '/api/users', { token: tok[k] })).status, 403);
      assert.equal((await t.api('GET', '/api/users', { token: tok.adm })).status, 200);
    });
    test('crear usuario con rol y validar duplicados', async () => {
      const body = { name: 'Nuevo Técnico', username: 'ntec', department: 'TIC', email: 'ntec@x.co', role: 'tecnico', password: 'Inicial123' };
      assert.equal((await t.api('POST', '/api/users', { token: tok.adm, body })).status, 201);
      let r = await t.api('POST', '/api/users', { token: tok.adm, body: { ...body, email: 'distinto@x.co' } });
      assert.equal(r.status, 409); assert.ok(r.body.fields.username);
      r = await t.api('POST', '/api/users', { token: tok.adm, body: { ...body, username: 'ntec2' } });
      assert.equal(r.status, 409); assert.ok(r.body.fields.email);
      assert.equal((await t.api('POST', '/api/users', { token: tok.adm, body: { ...body, username: 'otro', email: 'otro@x.co', role: 'superadmin' } })).status, 400);
      await t.login('ntec', 'Inicial123');
    });
    test('el admin crea usuarios sin correo y puede cambiar el nombre de usuario', async () => {
      const r = await t.api('POST', '/api/users', { token: tok.adm, body: { name: 'Sin Correo', username: 'sincorreo', department: 'Bodega', role: 'solicitante', password: 'Inicial123' } });
      assert.equal(r.status, 201);
      assert.equal((await t.api('POST', '/api/users', { token: tok.adm, body: { name: 'Sin Correo Dos', username: 'sincorreo2', department: 'Bodega', role: 'solicitante', password: 'Inicial123' } })).status, 201);
      assert.equal((await t.api('PATCH', `/api/users/${r.body.id}`, { token: tok.adm, body: { username: 'Con.Nuevo' } })).status, 200);
      const tk = await t.login('con.nuevo', 'Inicial123');
      assert.equal((await t.api('GET', '/api/me', { token: tk })).body.user.username, 'con.nuevo');
      const list = await t.api('GET', '/api/users?q=con.nuevo', { token: tok.adm });
      assert.equal(list.body.items.length, 1);
    });
    test('desactivar usuario cierra sus sesiones al instante', async () => {
      const id = await t.addUser({ name: 'A Desactivar', email: 'des@x.co' });
      const token = await t.login('des@x.co');
      assert.equal((await t.api('PATCH', `/api/users/${id}`, { token: tok.adm, body: { active: false } })).status, 200);
      assert.equal((await t.api('GET', '/api/me', { token })).status, 401);
    });
    test('el cambio de rol aplica de inmediato (el rol no vive en el token)', async () => {
      const id = await t.addUser({ name: 'Ascendido', email: 'asc@x.co', role: 'tecnico' });
      const token = await t.login('asc@x.co');
      assert.equal((await t.api('GET', '/api/staff', { token })).status, 200);
      await t.api('PATCH', `/api/users/${id}`, { token: tok.adm, body: { role: 'solicitante' } });
      assert.equal((await t.api('GET', '/api/staff', { token })).status, 403);
    });
    test('no puede degradarse a sí mismo ni dejar el sistema sin admin', async () => {
      assert.equal((await t.api('PATCH', `/api/users/${ids.adm}`, { token: tok.adm, body: { role: 'tecnico' } })).status, 409);
      assert.equal((await t.api('PATCH', `/api/users/${ids.adm}`, { token: tok.adm, body: { active: false } })).status, 409);
      const adm2 = await t.addUser({ name: 'Admin Dos', email: 'adm2@x.co', role: 'admin' });
      const tok2 = await t.login('adm2@x.co');
      assert.equal((await t.api('PATCH', `/api/users/${ids.adm}`, { token: tok2, body: { role: 'tecnico' } })).status, 200);
      assert.equal((await t.api('PATCH', `/api/users/${adm2}`, { token: tok2, body: { role: 'tecnico' } })).status, 409);
      await t.api('PATCH', `/api/users/${ids.adm}`, { token: tok2, body: { role: 'admin' } });
    });
    test('restablecer contraseña cierra sesiones y la nueva sirve', async () => {
      const id = await t.addUser({ name: 'Olvidadizo', email: 'olv@x.co' });
      const token = await t.login('olv@x.co');
      assert.equal((await t.api('PATCH', `/api/users/${id}`, { token: tok.adm, body: { password: 'Reset12345' } })).status, 200);
      assert.equal((await t.api('GET', '/api/me', { token })).status, 401);
      await t.login('olv@x.co', 'Reset12345');
    });
    test('categorías: crear, evitar duplicados, desactivar y respetar tickets existentes', async () => {
      const c = await t.api('POST', '/api/categories', { token: tok.adm, body: { name: 'Telefonía IP' } });
      assert.equal(c.status, 201);
      assert.equal((await t.api('POST', '/api/categories', { token: tok.adm, body: { name: 'Telefonía IP' } })).status, 409);
      const s = await t.api('POST', '/api/categories', { token: tok.adm, body: { name: 'Extensión sin tono', parent_id: c.body.id } });
      assert.equal(s.status, 201);
      assert.equal((await t.api('POST', '/api/categories', { token: tok.adm, body: { name: 'Hija de hija', parent_id: s.body.id } })).status, 400);
      let tk = await t.api('POST', '/api/tickets', { token: tok.sol, body: { title: 'Sin tono en extensión', description: 'La extensión 204 no da tono.', category_id: c.body.id, subcategory_id: s.body.id } });
      assert.equal(tk.status, 201);
      await t.api('PATCH', `/api/categories/${c.body.id}`, { token: tok.adm, body: { active: false } });
      const visible = (await t.api('GET', '/api/catalog', { token: tok.sol })).body.categories;
      assert.ok(!visible.some((x) => x.id === c.body.id));
      assert.ok((await t.api('GET', '/api/catalog?all=1', { token: tok.adm })).body.categories.some((x) => x.id === c.body.id));
      tk = await t.api('POST', '/api/tickets', { token: tok.sol, body: { title: 'Otro sin tono', description: 'Otra extensión sin tono.', category_id: c.body.id, subcategory_id: s.body.id } });
      assert.equal(tk.status, 400);
      assert.equal((await t.api('GET', '/api/tickets?q=Sin%20tono%20en', { token: tok.sol })).body.total, 1);
    });
    test('prioridades: crear, renombrar y nunca quedarse sin ninguna activa', async () => {
      assert.equal((await t.api('POST', '/api/priorities', { token: tok.tec, body: { name: 'Urgente', level: 5 } })).status, 403);
      assert.equal((await t.api('POST', '/api/priorities', { token: tok.adm, body: { name: 'Urgente', level: 5 } })).status, 201);
      const all = (await t.api('GET', '/api/catalog?all=1', { token: tok.adm })).body.priorities;
      let last;
      for (const p of all) last = await t.api('PATCH', `/api/priorities/${p.id}`, { token: tok.adm, body: { active: false } });
      assert.equal(last.status, 409);
      const [[n]] = await t.db.query('SELECT COUNT(*) AS n FROM priorities WHERE active=1');
      assert.equal(n.n, 1);
      for (const p of all) await t.api('PATCH', `/api/priorities/${p.id}`, { token: tok.adm, body: { active: true } });
      await t.api('PATCH', `/api/priorities/${all.find((p) => p.name === 'Urgente').id}`, { token: tok.adm, body: { active: false } });
    });
  });

  describe('Reportes y tablero (RF-020..023, RF-030)', () => {
    test('resumen con totales, categorías y tiempos', async () => {
      const done = (await t.newTicket(tok.sol, { title: 'Ticket resuelto para reportes' })).body;
      await t.api('PATCH', `/api/tickets/${done.id}`, { token: tok.tec, body: { status: 'Resuelto', solution: 'Se corrigió la configuración.' } });
      const r = await t.api('GET', '/api/reports/summary', { token: tok.lid });
      assert.equal(r.status, 200);
      assert.ok(r.body.total > 0);
      assert.equal(r.body.byStatus.reduce((s, x) => s + x.total, 0), r.body.total);
      assert.equal(r.body.byCategory.reduce((s, x) => s + x.total, 0), r.body.total);
      assert.ok(r.body.times.hoursToResolve.count >= 1);
      assert.ok(r.body.times.hoursToAssign.avg >= 0);
      assert.ok(r.body.topSubcategories.length > 0);
    });
    test('reportes: solo líder y admin', async () => {
      for (const k of ['sol', 'tec']) {
        assert.equal((await t.api('GET', '/api/reports/summary', { token: tok[k] })).status, 403);
        assert.equal((await t.api('GET', '/api/reports/export?type=tickets', { token: tok[k] })).status, 403);
      }
      assert.equal((await t.api('GET', '/api/reports/summary', { token: tok.adm })).status, 200);
    });
    test('el periodo filtra y un rango invertido se rechaza', async () => {
      assert.equal((await t.api('GET', '/api/reports/summary?from=2000-01-01&to=2000-01-31', { token: tok.lid })).body.total, 0);
      assert.equal((await t.api('GET', '/api/reports/summary?from=2026-12-31&to=2026-01-01', { token: tok.lid })).status, 400);
    });
    test('exportación CSV con BOM, separador ; y neutralización de fórmulas', async () => {
      await t.newTicket(tok.sol, { title: '=HYPERLINK("http://malo.example","clic")' });
      for (const type of ['tickets', 'status', 'category', 'times']) {
        const r = await t.api('GET', `/api/reports/export?type=${type}`, { token: tok.lid });
        assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /text\/csv/);
        assert.ok(r.text.split('\r\n')[0].includes(';'));
      }
      // fetch().text() descarta el BOM al decodificar; se verifica en los bytes reales
      const raw = new Uint8Array(await (await fetch(`${t.base}/api/reports/export?type=tickets`, { headers: { Authorization: `Bearer ${tok.lid}` } })).arrayBuffer());
      assert.deepEqual([...raw.slice(0, 3)], [0xef, 0xbb, 0xbf]);
      const csv = (await t.api('GET', '/api/reports/export?type=tickets', { token: tok.lid })).text;
      assert.ok(csv.includes("'=HYPERLINK") && !csv.includes(';=HYPERLINK') && !csv.includes('\n=HYPERLINK'));
    });
    test('tablero: cada rol cuenta solo lo que puede ver', async () => {
      const s = (await t.api('GET', '/api/stats', { token: tok.sol })).body;
      const mine = (await t.api('GET', '/api/tickets?pageSize=1', { token: tok.sol })).body.total;
      assert.equal(s.total, mine); assert.equal(s.byCategory, undefined);
      const a = (await t.api('GET', '/api/stats', { token: tok.adm })).body;
      assert.ok(a.total >= s.total && a.byCategory.length > 0);
    });
  });

  describe('Indicadores del solicitante: tiempo promedio y tendencia', () => {
    test('promedio y tendencia calculados sobre SUS casos; el personal no recibe este dato', async () => {
      const uid = await t.addUser({ name: 'Metricas Uno', email: 'metricas@x.co' });
      const tk = await t.login('metricas@x.co');
      const empty = (await t.api('GET', '/api/stats', { token: tk })).body.resolution;
      assert.deepEqual(empty, { count: 0, avgHours: null, trendPct: null });
      const mk = async (createdAgoH, hours) => {
        const r = (await t.newTicket(tk)).body;
        const end = new Date(Date.now() - createdAgoH * 3600000);
        const start = new Date(end.getTime() - hours * 3600000);
        const f = (d) => d.toISOString().slice(0, 19).replace('T', ' ');
        await t.db.query("UPDATE tickets SET status='Resuelto', created_at=?, resolved_at=? WHERE id=?", [f(start), f(end), r.id]);
      };
      await mk(10 * 24, 10); // resuelto hace 10 días, tardó 10 h  (ventana actual)
      await mk(40 * 24, 20); // resuelto hace 40 días, tardó 20 h  (ventana anterior)
      const res = (await t.api('GET', '/api/stats', { token: tk })).body.resolution;
      assert.equal(res.count, 2); assert.equal(res.avgHours, 15); assert.equal(res.trendPct, -50);
      assert.equal((await t.api('GET', '/api/stats', { token: tok.adm })).body.resolution, undefined);
      assert.ok(uid);
    });
  });

  describe('Notificaciones (RF-016)', () => {
    test('listar, contar, marcar y no tocar las ajenas', async () => {
      const list = (await t.api('GET', '/api/notifications', { token: tok.tec })).body;
      const unread = (await t.api('GET', '/api/notifications/unread-count', { token: tok.tec })).body.unread;
      assert.ok(list.length > 0 && unread > 0);
      assert.equal((await t.api('PATCH', `/api/notifications/${list[0].id}/read`, { token: tok.sol2 })).status, 404);
      assert.equal((await t.api('PATCH', `/api/notifications/${list[0].id}/read`, { token: tok.tec })).status, 200);
      await t.api('POST', '/api/notifications/read-all', { token: tok.tec });
      assert.equal((await t.api('GET', '/api/notifications/unread-count', { token: tok.tec })).body.unread, 0);
    });
  });

  describe('Auditoría (RF-028, RNF-010)', () => {
    test('registra acciones con quién, cuándo y qué; solo el admin la consulta', async () => {
      assert.equal((await t.api('GET', '/api/audit', { token: tok.lid })).status, 403);
      const r = (await t.api('GET', '/api/audit?pageSize=100', { token: tok.adm })).body;
      const actions = new Set(r.items.map((x) => x.action));
      for (const a of ['auth.login', 'auth.login_failed', 'ticket.create', 'ticket.update', 'ticket.assign', 'ticket.reopen', 'user.create', 'category.create', 'attachment.upload']) assert.ok(actions.has(a), a);
      assert.ok(r.items.every((x) => x.created_at && x.action));
      const login = r.items.find((x) => x.action === 'auth.login');
      assert.ok(login.user_name && login.ip);
    });
    test('la auditoría no guarda contraseñas', async () => {
      const [rows] = await t.db.query("SELECT detail FROM audit_log WHERE detail LIKE '%Reset12345%' OR detail LIKE '%Inicial123%' OR detail LIKE '%Clave1234%'");
      assert.equal(rows.length, 0);
    });
  });

  describe('Mantenimientos', () => {
    test('crear con validación; solicitante sin acceso', async () => {
      assert.equal((await t.api('POST', '/api/maintenance', { token: tok.tec, body: { kind: 'Inventado', equipment: 'PC' } })).status, 400);
      assert.equal((await t.api('POST', '/api/maintenance', { token: tok.tec, body: { kind: 'Preventivo', equipment: 'PC-01', scheduled_date: '2026-13-45' } })).status, 400);
      assert.equal((await t.api('POST', '/api/maintenance', { token: tok.tec, body: { kind: 'Preventivo', equipment: 'PC-01', scheduled_date: '2026-12-01' } })).status, 201);
      assert.equal((await t.api('GET', '/api/maintenance', { token: tok.sol })).status, 403);
      assert.equal((await t.api('GET', '/api/maintenance', { token: tok.lid })).body.length, 1);
    });
  });

  describe('Seguridad general', () => {
    test('cabeceras de seguridad y CSP estricta', async () => {
      const r = await t.api('GET', '/api/health');
      assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
      assert.ok(!/unsafe-inline/.test(r.headers.get('content-security-policy')));
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(r.headers.get('x-frame-options'), 'DENY');
      assert.equal(r.headers.get('x-powered-by'), null);
      assert.equal(r.headers.get('cache-control'), 'no-store');
    });
    test('rutas /api desconocidas devuelven JSON 404, no HTML', async () => {
      const r = await t.api('GET', '/api/no-existe');
      assert.equal(r.status, 404); assert.ok(r.body.error);
    });
    test('health no filtra detalles internos cuando la BD falla', async () => {
      const original = t.db.query;
      t.db.query = async () => { throw new Error('ECONNREFUSED 10.0.0.5:3306 secret-detail'); };
      const r = await t.api('GET', '/api/health');
      t.db.query = original;
      assert.equal(r.status, 503); assert.ok(!r.text.includes('10.0.0.5') && !r.text.includes('secret'));
    });
    test('un error inesperado devuelve 500 genérico y el servidor sigue vivo', async () => {
      const original = t.db.query;
      let n = 0;
      t.db.query = async (...a) => { if (++n === 3) throw new Error('boom interno con datos sensibles'); return original(...a); };
      const r = await t.api('GET', '/api/tickets', { token: tok.adm });
      t.db.query = original;
      assert.equal(r.status, 500); assert.ok(!r.text.includes('boom'));
      assert.equal((await t.api('GET', '/api/tickets', { token: tok.adm })).status, 200);
    });
  });
});
