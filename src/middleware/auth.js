'use strict';
const jwt = require('jsonwebtoken');
const { ApiError } = require('../lib/errors');
const { wrap } = require('../lib/wrap');

// Valida el JWT y además que la sesión exista y el usuario siga activo (RF-029, RF-003).
// El rol se lee de la base de datos en cada petición: un cambio de rol o una desactivación aplican de inmediato.
function makeAuth({ db, config }) {
  return wrap(async (req, res, next) => {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    if (!m) throw new ApiError(401, 'Debes iniciar sesión.');
    let payload;
    try {
      payload = jwt.verify(m[1], config.jwtSecret, { algorithms: ['HS256'] });
    } catch (_) {
      throw new ApiError(401, 'Tu sesión venció. Inicia sesión nuevamente.');
    }
    const [rows] = await db.query(
      `SELECT u.id, u.name, u.username, u.email, u.department, u.phone, u.role, u.active
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.jti = ? AND s.expires_at > ?`,
      [payload.jti, new Date()]
    );
    const u = rows[0];
    if (!u || !u.active) throw new ApiError(401, 'Tu sesión terminó. Inicia sesión nuevamente.');
    req.user = { id: u.id, name: u.name, username: u.username, email: u.email, department: u.department, phone: u.phone, role: u.role };
    req.jti = payload.jti;
    next();
  });
}

const requireRoles =
  (...allowed) =>
  (req, res, next) =>
    allowed.includes(req.user.role) ? next() : next(new ApiError(403, 'No tienes permisos para esta acción.'));

module.exports = { makeAuth, requireRoles };
