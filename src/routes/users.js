'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const { ApiError } = require('../lib/errors');
const { Validator } = require('../lib/validate');
const { wrap } = require('../lib/wrap');
const { audit, actorOf } = require('../lib/audit');
const { pageParams } = require('../lib/paging');
const { requireRoles } = require('../middleware/auth');

const ROLES = ['solicitante', 'tecnico', 'admin', 'lider'];
const USER_FIELDS = 'id,name,username,email,department,phone,role,active,created_at';

// Distingue si el duplicado es el usuario o el correo (MySQL nombra la clave; SQLite la columna).
function duplicateError(e) {
  const msg = String(e.sqlMessage || e.message || '');
  if (/key '[^']*email'|users\.email/i.test(msg)) return new ApiError(409, 'Ese correo ya está registrado.', { email: 'Ese correo ya está registrado.' });
  return new ApiError(409, 'Ese nombre de usuario ya existe.', { username: 'Ese nombre de usuario ya existe.' });
}

module.exports = function userRoutes({ db, auth }) {
  const r = express.Router();

  // Técnicos y administradores activos: sirve para asignar casos y filtrar (RF-009).
  r.get(
    '/staff',
    auth,
    requireRoles('tecnico', 'admin', 'lider'),
    wrap(async (req, res) => {
      const [rows] = await db.query(
        "SELECT id,name,role FROM users WHERE role IN ('tecnico','admin') AND active = 1 ORDER BY name"
      );
      res.json(rows);
    })
  );

  // RF-003: administración de usuarios
  r.get(
    '/users',
    auth,
    requireRoles('admin'),
    wrap(async (req, res) => {
      const where = [];
      const params = [];
      if (req.query.q) {
        const like = `%${String(req.query.q).trim().slice(0, 100)}%`;
        where.push('(name LIKE ? OR username LIKE ? OR email LIKE ? OR department LIKE ?)');
        params.push(like, like, like, like);
      }
      if (ROLES.includes(String(req.query.role))) {
        where.push('role = ?');
        params.push(String(req.query.role));
      }
      if (req.query.active === '1' || req.query.active === '0') {
        where.push('active = ?');
        params.push(Number(req.query.active));
      }
      const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const { page, pageSize, offset } = pageParams(req.query);
      const [[cnt]] = await db.query(`SELECT COUNT(*) AS total FROM users ${w}`, params);
      const [items] = await db.query(`SELECT ${USER_FIELDS} FROM users ${w} ORDER BY name LIMIT ? OFFSET ?`, [
        ...params,
        pageSize,
        offset
      ]);
      res.json({ items, total: cnt.total, page, pageSize });
    })
  );

  r.post(
    '/users',
    auth,
    requireRoles('admin'),
    wrap(async (req, res) => {
      const v = new Validator(req.body);
      v.string('name', { label: 'El nombre', required: true, min: 3, max: 120 })
        .username('username', { required: true })
        .email('email')
        .string('department', { label: 'El área', required: true, min: 2, max: 120 })
        .string('phone', { label: 'El teléfono', max: 30, def: '' })
        .enum('role', ROLES, { label: 'El rol', required: true })
        .password('password', { label: 'La contraseña inicial' })
        .bool('active', { def: true });
      const d = v.done();
      const hash = await bcrypt.hash(d.password, 10);
      let id;
      try {
        const [ins] = await db.query(
          'INSERT INTO users (name,username,email,password,department,phone,role,active) VALUES (?,?,?,?,?,?,?,?)',
          [d.name, d.username, d.email || null, hash, d.department, d.phone, d.role, d.active ? 1 : 0]
        );
        id = ins.insertId;
      } catch (e) {
        if (e.code === 'ER_DUP_ENTRY') throw duplicateError(e);
        throw e;
      }
      await audit(db, actorOf(req), 'user.create', 'user', id, { username: d.username, role: d.role });
      res.status(201).json({ message: 'Usuario creado.', id });
    })
  );

  r.patch(
    '/users/:id',
    auth,
    requireRoles('admin'),
    wrap(async (req, res) => {
      const id = Number(req.params.id);
      const [rows] = await db.query(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [id]);
      const u = rows[0];
      if (!u) throw new ApiError(404, 'Usuario no encontrado.');
      const v = new Validator(req.body);
      v.string('name', { label: 'El nombre', min: 3, max: 120 })
        .username('username')
        .email('email')
        .string('department', { label: 'El área', min: 2, max: 120 })
        .string('phone', { label: 'El teléfono', max: 30 })
        .enum('role', ROLES, { label: 'El rol' })
        .bool('active')
        .password('password', { label: 'La contraseña', required: false });
      const d = v.done();
      // El correo es opcional: enviarlo vacío lo borra.
      const clearEmail = req.body && req.body.email === '' && u.email;

      const nextRole = d.role !== undefined ? d.role : u.role;
      const nextActive = d.active !== undefined ? d.active : !!u.active;
      if (id === req.user.id && (nextRole !== u.role || !nextActive)) {
        throw new ApiError(409, 'No puedes cambiar tu propio rol ni desactivar tu propia cuenta.');
      }
      if (u.role === 'admin' && u.active && (nextRole !== 'admin' || !nextActive)) {
        const [[others]] = await db.query(
          "SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1 AND id <> ?",
          [id]
        );
        if (!others.n) throw new ApiError(409, 'Debe quedar al menos un administrador activo.');
      }

      const sets = [];
      const params = [];
      for (const k of ['name', 'username', 'email', 'department', 'phone', 'role']) {
        if (d[k] !== undefined) {
          sets.push(`${k} = ?`);
          params.push(d[k]);
        }
      }
      if (clearEmail) sets.push('email = NULL');
      if (d.active !== undefined) {
        sets.push('active = ?');
        params.push(d.active ? 1 : 0);
      }
      if (d.password !== undefined) {
        sets.push('password = ?');
        params.push(await bcrypt.hash(d.password, 10));
      }
      if (!sets.length) return res.json({ message: 'No hay cambios para guardar.' });
      sets.push('updated_at = CURRENT_TIMESTAMP');
      try {
        await db.query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
      } catch (e) {
        if (e.code === 'ER_DUP_ENTRY') throw duplicateError(e);
        throw e;
      }
      // Desactivar o restablecer contraseña cierra las sesiones abiertas de ese usuario.
      if (d.active === false || d.password !== undefined) await db.query('DELETE FROM sessions WHERE user_id = ?', [id]);
      const changed = Object.keys(d).filter((k) => k !== 'password');
      await audit(db, actorOf(req), 'user.update', 'user', id, {
        changed,
        password_reset: d.password !== undefined,
        ...(d.role !== undefined ? { role: d.role } : {}),
        ...(d.active !== undefined ? { active: d.active } : {})
      });
      res.json({ message: 'Usuario actualizado.' });
    })
  );

  return r;
};
