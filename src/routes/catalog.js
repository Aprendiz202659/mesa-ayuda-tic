'use strict';
const express = require('express');
const { ApiError } = require('../lib/errors');
const { Validator } = require('../lib/validate');
const { wrap } = require('../lib/wrap');
const { audit, actorOf } = require('../lib/audit');
const { requireRoles } = require('../middleware/auth');

module.exports = function catalogRoutes({ db, auth }) {
  const r = express.Router();

  // Categorías (con subcategorías) y prioridades. Los usuarios normales solo ven lo activo.
  r.get(
    '/catalog',
    auth,
    wrap(async (req, res) => {
      const all = req.user.role === 'admin' && req.query.all === '1';
      const [cats] = await db.query('SELECT id,parent_id,name,description,active FROM categories ORDER BY name');
      const [prios] = await db.query('SELECT id,name,level,description,active FROM priorities ORDER BY level');
      const visible = (x) => all || x.active;
      const parents = cats.filter((c) => c.parent_id === null && visible(c));
      res.json({
        categories: parents.map((p) => ({ ...p, children: cats.filter((c) => c.parent_id === p.id && visible(c)) })),
        priorities: prios.filter(visible)
      });
    })
  );

  // RF-024
  r.post(
    '/categories',
    auth,
    requireRoles('admin'),
    wrap(async (req, res) => {
      const v = new Validator(req.body);
      v.string('name', { label: 'El nombre', required: true, min: 2, max: 120 })
        .string('description', { label: 'La descripción', max: 255, def: '' })
        .int('parent_id', { label: 'La categoría padre' });
      const d = v.done();
      const parentId = d.parent_id === undefined ? null : d.parent_id;
      if (parentId !== null) {
        const [p] = await db.query('SELECT id FROM categories WHERE id = ? AND parent_id IS NULL', [parentId]);
        if (!p.length) throw new ApiError(400, 'Revisa los campos marcados.', { parent_id: 'La categoría padre no existe.' });
      }
      const [dup] =
        parentId === null
          ? await db.query('SELECT id FROM categories WHERE parent_id IS NULL AND name = ?', [d.name])
          : await db.query('SELECT id FROM categories WHERE parent_id = ? AND name = ?', [parentId, d.name]);
      if (dup.length) throw new ApiError(409, 'Ya existe un elemento con ese nombre.', { name: 'Ya existe un elemento con ese nombre.' });
      const [ins] = await db.query('INSERT INTO categories (parent_id,name,description) VALUES (?,?,?)', [
        parentId,
        d.name,
        d.description
      ]);
      await audit(db, actorOf(req), 'category.create', 'category', ins.insertId, { name: d.name, parent_id: parentId });
      res.status(201).json({ message: 'Categoría creada.', id: ins.insertId });
    })
  );

  // Las categorías no se borran (las solicitudes existentes las referencian): se desactivan.
  r.patch(
    '/categories/:id',
    auth,
    requireRoles('admin'),
    wrap(async (req, res) => {
      const id = Number(req.params.id);
      const [rows] = await db.query('SELECT id,parent_id,name FROM categories WHERE id = ?', [id]);
      const c = rows[0];
      if (!c) throw new ApiError(404, 'Categoría no encontrada.');
      const v = new Validator(req.body);
      v.string('name', { label: 'El nombre', min: 2, max: 120 })
        .string('description', { label: 'La descripción', max: 255 })
        .bool('active');
      const d = v.done();
      if (d.name !== undefined && d.name !== c.name) {
        const [dup] =
          c.parent_id === null
            ? await db.query('SELECT id FROM categories WHERE parent_id IS NULL AND name = ? AND id <> ?', [d.name, id])
            : await db.query('SELECT id FROM categories WHERE parent_id = ? AND name = ? AND id <> ?', [c.parent_id, d.name, id]);
        if (dup.length) throw new ApiError(409, 'Ya existe un elemento con ese nombre.', { name: 'Ya existe un elemento con ese nombre.' });
      }
      const sets = [];
      const params = [];
      if (d.name !== undefined) (sets.push('name = ?'), params.push(d.name));
      if (d.description !== undefined) (sets.push('description = ?'), params.push(d.description));
      if (d.active !== undefined) (sets.push('active = ?'), params.push(d.active ? 1 : 0));
      if (!sets.length) return res.json({ message: 'No hay cambios para guardar.' });
      await db.query(`UPDATE categories SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
      await audit(db, actorOf(req), 'category.update', 'category', id, d);
      res.json({ message: 'Categoría actualizada.' });
    })
  );

  // RF-025
  r.post(
    '/priorities',
    auth,
    requireRoles('admin'),
    wrap(async (req, res) => {
      const v = new Validator(req.body);
      v.string('name', { label: 'El nombre', required: true, min: 2, max: 60 })
        .int('level', { label: 'El nivel', required: true, min: 1, max: 20 })
        .string('description', { label: 'La descripción', max: 255, def: '' });
      const d = v.done();
      const [dup] = await db.query('SELECT id FROM priorities WHERE name = ?', [d.name]);
      if (dup.length) throw new ApiError(409, 'Ya existe una prioridad con ese nombre.', { name: 'Ya existe una prioridad con ese nombre.' });
      const [ins] = await db.query('INSERT INTO priorities (name,level,description) VALUES (?,?,?)', [d.name, d.level, d.description]);
      await audit(db, actorOf(req), 'priority.create', 'priority', ins.insertId, d);
      res.status(201).json({ message: 'Prioridad creada.', id: ins.insertId });
    })
  );

  r.patch(
    '/priorities/:id',
    auth,
    requireRoles('admin'),
    wrap(async (req, res) => {
      const id = Number(req.params.id);
      const [rows] = await db.query('SELECT id,name,active FROM priorities WHERE id = ?', [id]);
      const p = rows[0];
      if (!p) throw new ApiError(404, 'Prioridad no encontrada.');
      const v = new Validator(req.body);
      v.string('name', { label: 'El nombre', min: 2, max: 60 })
        .int('level', { label: 'El nivel', min: 1, max: 20 })
        .string('description', { label: 'La descripción', max: 255 })
        .bool('active');
      const d = v.done();
      if (d.name !== undefined && d.name !== p.name) {
        const [dup] = await db.query('SELECT id FROM priorities WHERE name = ? AND id <> ?', [d.name, id]);
        if (dup.length) throw new ApiError(409, 'Ya existe una prioridad con ese nombre.', { name: 'Ya existe una prioridad con ese nombre.' });
      }
      if (d.active === false && p.active) {
        const [[others]] = await db.query('SELECT COUNT(*) AS n FROM priorities WHERE active = 1 AND id <> ?', [id]);
        if (!others.n) throw new ApiError(409, 'Debe quedar al menos una prioridad activa.');
      }
      const sets = [];
      const params = [];
      for (const k of ['name', 'level', 'description']) {
        if (d[k] !== undefined) (sets.push(`${k} = ?`), params.push(d[k]));
      }
      if (d.active !== undefined) (sets.push('active = ?'), params.push(d.active ? 1 : 0));
      if (!sets.length) return res.json({ message: 'No hay cambios para guardar.' });
      await db.query(`UPDATE priorities SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
      await audit(db, actorOf(req), 'priority.update', 'priority', id, d);
      res.json({ message: 'Prioridad actualizada.' });
    })
  );

  return r;
};
