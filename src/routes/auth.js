'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { ApiError } = require('../lib/errors');
const { Validator, passwordProblem, normalizeUsername } = require('../lib/validate');
const { wrap } = require('../lib/wrap');
const { audit, actorOf } = require('../lib/audit');
const { createLimiter } = require('../middleware/rateLimit');

// Hash de relleno: se compara aunque el usuario no exista para que el tiempo de respuesta no delate cuentas.
const DUMMY_HASH = bcrypt.hashSync('relleno-no-valido-1', 10);

function tooMany(limiter, key) {
  const e = new ApiError(429, 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.');
  e.retryAfter = limiter.retryAfterSeconds(key);
  return e;
}

module.exports = function authRoutes({ db, config, auth }) {
  const r = express.Router();
  const failByUser = createLimiter({ windowMs: 15 * 60 * 1000, max: 5 });
  const failByIp = createLimiter({ windowMs: 15 * 60 * 1000, max: 30 });
  // Solo cuentan los registros exitosos: equivocarse en el formulario no bloquea a nadie.
  const registerByIp = createLimiter({ windowMs: 60 * 60 * 1000, max: 20 });

  async function openSession(user) {
    const jti = crypto.randomUUID();
    const expires = new Date(Date.now() + config.sessionHours * 3600 * 1000);
    await db.query('DELETE FROM sessions WHERE expires_at < ?', [new Date()]);
    await db.query('INSERT INTO sessions (jti,user_id,expires_at) VALUES (?,?,?)', [jti, user.id, expires]);
    return jwt.sign({ sub: user.id, jti }, config.jwtSecret, {
      algorithm: 'HS256',
      expiresIn: `${config.sessionHours}h`
    });
  }

  // Datos públicos que la pantalla de inicio necesita antes de autenticarse.
  r.get('/config', (req, res) =>
    res.json({
      allowSelfRegister: config.allowSelfRegister,
      maxUploadMb: config.maxUploadMb,
      maxAttachments: config.maxAttachmentsPerTicket,
      supportPhone: config.supportPhone,
      supportEmail: config.supportEmail,
      version: require('../../package.json').version,
      uploadExtensions: require('./attachments').ALLOWED_EXTENSIONS
    })
  );

  // RF-003 / privacidad: el registro público siempre crea "solicitante" y exige aceptar el tratamiento de datos.
  r.post(
    '/register',
    wrap(async (req, res) => {
      if (!config.allowSelfRegister) {
        throw new ApiError(403, 'El registro público está deshabilitado. Solicita tu cuenta al administrador.');
      }
      if (registerByIp.blocked(req.ip)) throw tooMany(registerByIp, req.ip);
      const v = new Validator(req.body);
      v.string('name', { label: 'El nombre', required: true, min: 3, max: 120 })
        .string('department', { label: 'El área', required: true, min: 2, max: 120 })
        .username('username', { required: true })
        .password('password')
        .mustAccept('accept_privacy', 'Debes aceptar el tratamiento de tus datos personales para crear la cuenta.');
      const b = req.body || {};
      if (b.password_confirm !== undefined && b.password_confirm !== b.password) {
        v.fail('password_confirm', 'Las contraseñas no coinciden.');
      }
      const d = v.done();
      const hash = await bcrypt.hash(d.password, 10);
      let insertId;
      try {
        const [result] = await db.query(
          `INSERT INTO users (name,username,password,department,role,privacy_accepted_at)
           VALUES (?,?,?,?,'solicitante',?)`,
          [d.name, d.username, hash, d.department, new Date()]
        );
        insertId = result.insertId;
        registerByIp.hit(req.ip);
      } catch (e) {
        if (e.code === 'ER_DUP_ENTRY') throw new ApiError(409, 'Ese nombre de usuario ya existe. Elige otro.', { username: 'Ese nombre de usuario ya existe. Elige otro.' });
        throw e;
      }
      await audit(db, { id: insertId, ip: req.ip }, 'user.register', 'user', insertId, { username: d.username });
      res.status(201).json({ message: 'Cuenta creada. Ya puedes iniciar sesión.', id: insertId });
    })
  );

  // RF-001: ante credenciales inválidas no se revela cuál dato falló.
  r.post(
    '/login',
    wrap(async (req, res) => {
      const b = req.body || {};
      if (typeof b.username !== 'string' || typeof b.password !== 'string' || !b.username.trim() || !b.password) {
        throw new ApiError(400, 'Ingresa tu usuario y tu contraseña.');
      }
      const username = normalizeUsername(b.username).slice(0, 60);
      const keyUser = `${req.ip}|${username}`;
      if (failByUser.blocked(keyUser)) throw tooMany(failByUser, keyUser);
      if (failByIp.blocked(req.ip)) throw tooMany(failByIp, req.ip);

      const [rows] = await db.query(
        'SELECT id,name,username,email,password,department,phone,role,active FROM users WHERE username = ?',
        [username]
      );
      const u = rows[0];
      const ok = await bcrypt.compare(b.password.slice(0, 200), u ? u.password : DUMMY_HASH);
      if (!u || !ok) {
        failByUser.hit(keyUser);
        failByIp.hit(req.ip);
        await audit(db, { id: u ? u.id : null, ip: req.ip }, 'auth.login_failed', 'user', u ? u.id : null, { username });
        throw new ApiError(401, 'Usuario o contraseña incorrectos.');
      }
      if (!u.active) throw new ApiError(403, 'Tu cuenta está desactivada. Contacta al administrador.');
      failByUser.reset(keyUser);
      const token = await openSession(u);
      await audit(db, { id: u.id, ip: req.ip }, 'auth.login', 'user', u.id);
      res.json({
        token,
        user: { id: u.id, name: u.name, username: u.username, email: u.email, department: u.department, phone: u.phone, role: u.role }
      });
    })
  );

  // RF-029: cierre de sesión real (se elimina la sesión en el servidor, no solo el token del navegador).
  r.post(
    '/logout',
    auth,
    wrap(async (req, res) => {
      await db.query('DELETE FROM sessions WHERE jti = ?', [req.jti]);
      await audit(db, actorOf(req), 'auth.logout', 'user', req.user.id);
      res.json({ message: 'Sesión cerrada.' });
    })
  );

  r.get('/me', auth, (req, res) => res.json({ user: req.user }));

  r.post(
    '/me/password',
    auth,
    wrap(async (req, res) => {
      const b = req.body || {};
      const problem = passwordProblem(b.new_password, 'La nueva contraseña');
      if (typeof b.current_password !== 'string' || !b.current_password) {
        throw new ApiError(400, 'Revisa los campos marcados.', { current_password: 'Ingresa tu contraseña actual.' });
      }
      if (problem) throw new ApiError(400, 'Revisa los campos marcados.', { new_password: problem });
      const [rows] = await db.query('SELECT password FROM users WHERE id = ?', [req.user.id]);
      if (!rows[0] || !(await bcrypt.compare(b.current_password.slice(0, 200), rows[0].password))) {
        throw new ApiError(400, 'Revisa los campos marcados.', { current_password: 'La contraseña actual no es correcta.' });
      }
      const hash = await bcrypt.hash(b.new_password, 10);
      await db.query('UPDATE users SET password = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [hash, req.user.id]);
      // Se cierran las demás sesiones de la cuenta; la actual se mantiene.
      await db.query('DELETE FROM sessions WHERE user_id = ? AND jti <> ?', [req.user.id, req.jti]);
      await audit(db, actorOf(req), 'user.password_change', 'user', req.user.id);
      res.json({ message: 'Contraseña actualizada.' });
    })
  );

  return r;
};
