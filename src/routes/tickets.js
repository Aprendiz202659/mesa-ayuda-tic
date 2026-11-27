'use strict';
const express = require('express');
const crypto = require('crypto');
const { ApiError } = require('../lib/errors');
const { Validator } = require('../lib/validate');
const { wrap } = require('../lib/wrap');
const { audit, actorOf } = require('../lib/audit');
const { pageParams } = require('../lib/paging');
const { rangeFromQuery } = require('../lib/time');
const { addEvent, notify, notifyMany, truncate } = require('../lib/events');
const { visibility, permissions } = require('../lib/perms');
const { IMPACTS, URGENCIES, suggestPriority } = require('../lib/priority');
const {
  STATUSES, MANAGE_STATUSES, OPEN_STATUSES, TICKET_FROM, LIST_SELECT, ticketCode, loadTicket, getVisibleTicket
} = require('../lib/tickets');

const SORTS = { created: 't.created_at', updated: 't.updated_at', priority: 'p.level', status: 't.status' };
const intOrNull = (v) => (/^\d+$/.test(String(v)) ? Number(v) : null);

// RF-017 / RF-018: búsqueda por número o palabras clave y filtros combinables. Siempre limitado por permisos.
function buildFilters(user, q, config) {
  const vis = visibility(user);
  const where = [vis.sql];
  const params = [...vis.params];
  if (q.q) {
    const like = `%${String(q.q).trim().slice(0, 100)}%`;
    where.push('(t.code LIKE ? OR t.title LIKE ? OR t.description LIKE ?)');
    params.push(like, like, like);
  }
  if (q.status) {
    const list = String(q.status).split(',').filter((s) => STATUSES.includes(s));
    if (list.length) (where.push('t.status IN (?)'), params.push(list));
  }
  if (q.open === '1') (where.push('t.status IN (?)'), params.push(OPEN_STATUSES));
  const cat = intOrNull(q.category_id);
  if (cat) (where.push('t.category_id = ?'), params.push(cat));
  const pri = intOrNull(q.priority_id);
  if (pri) (where.push('t.priority_id = ?'), params.push(pri));
  if (q.technician_id === 'none') where.push('t.technician_id IS NULL');
  else if (q.technician_id === 'me') (where.push('t.technician_id = ?'), params.push(user.id));
  else if (intOrNull(q.technician_id)) (where.push('t.technician_id = ?'), params.push(intOrNull(q.technician_id)));
  if (q.requester && user.role !== 'solicitante') {
    const like = `%${String(q.requester).trim().slice(0, 100)}%`;
    where.push('(u.name LIKE ? OR u.username LIKE ? OR u.email LIKE ?)');
    params.push(like, like, like);
  }
  if (q.from || q.to) {
    const { start, end } = rangeFromQuery(q, config.tzOffsetMinutes, { defaultDays: 36500, openEnd: true });
    where.push('t.created_at >= ? AND t.created_at < ?');
    params.push(start, end);
  }
  return { where: where.join(' AND '), params };
}

module.exports = function ticketRoutes({ db, config, auth }) {
  const r = express.Router();
  r.use('/tickets', auth);

  // RF-010 / RF-017 / RF-018
  r.get('/tickets', wrap(async (req, res) => {
    const { where, params } = buildFilters(req.user, req.query, config);
    const { page, pageSize, offset } = pageParams(req.query);
    const col = SORTS[req.query.sort] || SORTS.created;
    const dir = req.query.dir === 'asc' ? 'ASC' : 'DESC';
    const [[cnt]] = await db.query(`SELECT COUNT(*) AS total ${TICKET_FROM} WHERE ${where}`, params);
    const [items] = await db.query(
      `${LIST_SELECT} ${TICKET_FROM} WHERE ${where} ORDER BY ${col} ${dir}, t.id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );
    res.json({ items, total: cnt.total, page, pageSize });
  }));

  // RF-004 / RF-005 / RF-008 / RF-026 / RF-027
  r.post('/tickets', wrap(async (req, res) => {
    const v = new Validator(req.body);
    v.string('title', { label: 'El título', required: true, min: 5, max: 160 })
      .string('description', { label: 'La descripción', required: true, min: 10, max: 5000 })
      .int('category_id', { label: 'La categoría', required: true })
      .int('subcategory_id', { label: 'El tipo de requerimiento', required: true })
      .enum('impact', IMPACTS, { label: 'El impacto', def: 'Medio' })
      .enum('urgency', URGENCIES, { label: 'La urgencia', def: 'Media' })
      .string('department', { label: 'El área', max: 120, def: req.user.department || '' })
      .string('location', { label: 'La ubicación', max: 180, def: '' })
      .string('contact', { label: 'El contacto', max: 160, def: req.user.phone || req.user.email || '' });
    const d = v.done();

    const [cats] = await db.query('SELECT id,parent_id,name,active FROM categories WHERE id IN (?)', [[d.category_id, d.subcategory_id]]);
    const cat = cats.find((c) => c.id === d.category_id && c.parent_id === null && c.active);
    const sub = cats.find((c) => c.id === d.subcategory_id && c.parent_id === d.category_id && c.active);
    const fields = {};
    if (!cat) fields.category_id = 'Selecciona una categoría válida.';
    if (!sub) fields.subcategory_id = 'Selecciona un tipo de requerimiento válido para esa categoría.';
    if (Object.keys(fields).length) throw new ApiError(400, 'Revisa los campos marcados.', fields);

    const [prios] = await db.query('SELECT id,name,level FROM priorities WHERE active = 1 ORDER BY level ASC');
    if (!prios.length) throw new ApiError(409, 'No hay prioridades activas configuradas. Avisa al administrador.');
    const prio = suggestPriority(d.impact, d.urgency, prios);

    const created = await db.tx(async (ex) => {
      const [ins] = await ex.query(
        `INSERT INTO tickets (code,user_id,title,description,category_id,subcategory_id,impact,urgency,priority_id,department,location,contact)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        [`TMP-${crypto.randomUUID()}`, req.user.id, d.title, d.description, d.category_id, d.subcategory_id, d.impact, d.urgency, prio.id, d.department, d.location, d.contact]
      );
      const id = ins.insertId;
      const code = ticketCode(id);
      await ex.query('UPDATE tickets SET code = ? WHERE id = ?', [code, id]);
      await addEvent(ex, { ticketId: id, userId: req.user.id, type: 'creado', to: prio.name, detail: `${cat.name} / ${sub.name}` });
      const [staff] = await ex.query("SELECT id FROM users WHERE role IN ('tecnico','admin') AND active = 1");
      await notifyMany(ex, staff.map((s) => s.id), id, `Nuevo requerimiento ${code}: ${d.title}`, req.user.id);
      return { id, code };
    });
    await audit(db, actorOf(req), 'ticket.create', 'ticket', created.id, { code: created.code });
    res.status(201).json({ message: `Solicitud ${created.code} registrada.`, ...created, priority: prio.name });
  }));

  // RF-019: detalle con historial. El solicitante no ve las notas internas.
  r.get('/tickets/:id', wrap(async (req, res) => {
    const t = await getVisibleTicket(db, req.user, req.params.id);
    const internalFilter = req.user.role === 'solicitante' ? 'AND e.is_internal = 0' : '';
    const [events] = await db.query(
      `SELECT e.id, e.type, e.from_value, e.to_value, e.detail, e.is_internal, e.created_at, e.user_id,
              u.name AS author, u.role AS author_role
         FROM ticket_events e LEFT JOIN users u ON u.id = e.user_id
        WHERE e.ticket_id = ? ${internalFilter} ORDER BY e.created_at ASC, e.id ASC`,
      [t.id]
    );
    const [attachments] = await db.query(
      `SELECT a.id, a.original_name, a.mime, a.size, a.created_at, u.name AS uploader
         FROM attachments a JOIN users u ON u.id = a.uploaded_by WHERE a.ticket_id = ? ORDER BY a.id`,
      [t.id]
    );
    res.json({ ticket: t, events, attachments, can: permissions(req.user, t) });
  }));

  // RF-011 / RF-013 / RF-014 / RN-005 / RN-006: estado, solución y prioridad
  r.patch('/tickets/:id', wrap(async (req, res) => {
    const t = await getVisibleTicket(db, req.user, req.params.id);
    if (t.status === 'Cerrado') throw new ApiError(409, 'El ticket está cerrado. Reábrelo para modificarlo.');
    if (!permissions(req.user, t).manage) throw new ApiError(403, 'No tienes permisos para gestionar este ticket.');
    const v = new Validator(req.body);
    v.enum('status', MANAGE_STATUSES, { label: 'El estado' })
      .string('solution', { label: 'La solución', max: 5000 })
      .int('priority_id', { label: 'La prioridad' });
    const d = v.done();

    const nextStatus = d.status || t.status;
    const prevSolution = t.solution || '';
    const nextSolution = d.solution !== undefined ? d.solution : prevSolution;
    if ((nextStatus === 'Resuelto' || nextStatus === 'Cerrado') && !nextSolution.trim()) {
      throw new ApiError(400, 'Debes describir la solución antes de resolver o cerrar el ticket.', {
        solution: 'La solución es obligatoria para resolver o cerrar.'
      });
    }
    let newPriority = null;
    if (d.priority_id && d.priority_id !== t.priority_id) {
      const [p] = await db.query('SELECT id,name FROM priorities WHERE id = ? AND active = 1', [d.priority_id]);
      if (!p.length) throw new ApiError(400, 'Revisa los campos marcados.', { priority_id: 'La prioridad no es válida.' });
      newPriority = p[0];
    }
    const statusChanged = nextStatus !== t.status;
    const solutionChanged = nextSolution !== prevSolution;
    if (!statusChanged && !solutionChanged && !newPriority) return res.json({ message: 'No hay cambios para guardar.', changed: false });
    // Al avanzar el estado de un ticket sin técnico, quien lo gestiona lo toma.
    const autoAssign = statusChanged && t.technician_id == null;
    const now = new Date();

    const conflict = await db.tx(async (ex) => {
      const sets = ['updated_at = CURRENT_TIMESTAMP'];
      const p = [];
      if (statusChanged) {
        sets.push('status = ?'); p.push(nextStatus);
        if (nextStatus === 'Resuelto') (sets.push('resolved_at = COALESCE(resolved_at, ?)'), p.push(now));
        else if (nextStatus === 'Cerrado') {
          sets.push('resolved_at = COALESCE(resolved_at, ?)', 'closed_at = ?', 'closed_by = ?');
          p.push(now, now, req.user.id);
        } else sets.push('resolved_at = NULL');
      }
      if (solutionChanged) (sets.push('solution = ?'), p.push(nextSolution));
      if (newPriority) (sets.push('priority_id = ?'), p.push(newPriority.id));
      if (autoAssign) (sets.push('technician_id = ?', 'assigned_at = ?'), p.push(req.user.id, now));
      const [u] = await ex.query(`UPDATE tickets SET ${sets.join(', ')} WHERE id = ? AND status = ?`, [...p, t.id, t.status]);
      if (!u.affectedRows) return true;
      if (autoAssign) await addEvent(ex, { ticketId: t.id, userId: req.user.id, type: 'asignacion', to: req.user.name, detail: 'Tomó el caso al actualizar su estado.' });
      if (statusChanged) await addEvent(ex, { ticketId: t.id, userId: req.user.id, type: 'estado', from: t.status, to: nextStatus });
      if (solutionChanged) await addEvent(ex, { ticketId: t.id, userId: req.user.id, type: 'solucion', detail: nextSolution });
      if (newPriority) await addEvent(ex, { ticketId: t.id, userId: req.user.id, type: 'prioridad', from: t.priority, to: newPriority.name });
      if (t.user_id !== req.user.id && (statusChanged || solutionChanged)) {
        const extra = nextStatus === 'Resuelto' || nextStatus === 'Cerrado' ? ` Solución: ${truncate(nextSolution, 250)}` : '';
        await notify(ex, t.user_id, t.id, statusChanged
          ? `Tu ticket ${t.code} cambió a "${nextStatus}".${extra}`
          : `Se actualizó la solución de tu ticket ${t.code}.`);
      }
      return false;
    });
    if (conflict) throw new ApiError(409, 'El ticket cambió mientras lo editabas. Recarga e inténtalo de nuevo.');
    await audit(db, actorOf(req), 'ticket.update', 'ticket', t.id, {
      code: t.code, ...(statusChanged ? { status: [t.status, nextStatus] } : {}), ...(newPriority ? { priority: [t.priority, newPriority.name] } : {}), ...(solutionChanged ? { solution_changed: true } : {})
    });
    res.json({ message: 'Ticket actualizado.', changed: true });
  }));

  // RF-009 / RN-007: asignar o reasignar. Admin y líder a cualquiera; el técnico solo se toma casos sin responsable.
  r.post('/tickets/:id/assign', wrap(async (req, res) => {
    const t = await getVisibleTicket(db, req.user, req.params.id);
    if (t.status === 'Cerrado') throw new ApiError(409, 'El ticket está cerrado. Reábrelo para asignarlo.');
    const perms = permissions(req.user, t);
    const v = new Validator(req.body);
    v.int('technician_id', { label: 'El técnico', required: true });
    const d = v.done();
    if (!perms.assign && !(perms.assignSelf && d.technician_id === req.user.id)) {
      throw new ApiError(403, 'No tienes permisos para asignar este ticket.');
    }
    const [rows] = await db.query("SELECT id,name FROM users WHERE id = ? AND role IN ('tecnico','admin') AND active = 1", [d.technician_id]);
    if (!rows.length) throw new ApiError(400, 'Revisa los campos marcados.', { technician_id: 'Selecciona un técnico activo.' });
    const tech = rows[0];
    if (t.technician_id === tech.id) return res.json({ message: 'El ticket ya estaba asignado a esa persona.', changed: false });
    const nextStatus = t.status === 'Nuevo' ? 'Asignado' : t.status;
    const conflict = await db.tx(async (ex) => {
      const [u] = await ex.query(
        'UPDATE tickets SET technician_id = ?, assigned_at = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = ?',
        [tech.id, new Date(), nextStatus, t.id, t.status]
      );
      if (!u.affectedRows) return true;
      await addEvent(ex, { ticketId: t.id, userId: req.user.id, type: 'asignacion', from: t.technician || null, to: tech.name });
      if (nextStatus !== t.status) await addEvent(ex, { ticketId: t.id, userId: req.user.id, type: 'estado', from: t.status, to: nextStatus });
      await notifyMany(ex, [tech.id], t.id, `Se te asignó el ticket ${t.code}: ${t.title}`, req.user.id);
      if (t.technician_id) await notifyMany(ex, [t.technician_id], t.id, `El ticket ${t.code} fue reasignado a ${tech.name}.`, req.user.id);
      await notifyMany(ex, [t.user_id], t.id, `Tu ticket ${t.code} fue asignado a ${tech.name}.`, req.user.id);
      return false;
    });
    if (conflict) throw new ApiError(409, 'El ticket cambió mientras lo editabas. Recarga e inténtalo de nuevo.');
    await audit(db, actorOf(req), 'ticket.assign', 'ticket', t.id, { code: t.code, from: t.technician || null, to: tech.name });
    res.json({ message: `Ticket asignado a ${tech.name}.`, changed: true });
  }));

  // RF-012: comentarios (y notas internas solo para el personal)
  r.post('/tickets/:id/comments', wrap(async (req, res) => {
    const t = await getVisibleTicket(db, req.user, req.params.id);
    const perms = permissions(req.user, t);
    if (!perms.comment) throw new ApiError(409, 'El ticket está cerrado. Reábrelo para comentar.');
    const v = new Validator(req.body);
    v.string('message', { label: 'El comentario', required: true, min: 1, max: 2000 }).bool('is_internal', { def: false });
    const d = v.done();
    if (d.is_internal && !perms.internalNote) throw new ApiError(403, 'No puedes crear notas internas.');
    await db.tx(async (ex) => {
      await addEvent(ex, { ticketId: t.id, userId: req.user.id, type: 'comentario', detail: d.message, internal: d.is_internal });
      if (!d.is_internal) {
        if (req.user.id === t.user_id) {
          // El solicitante respondió: si el caso esperaba su respuesta, vuelve a "En proceso".
          if (t.status === 'En espera del usuario') {
            await ex.query("UPDATE tickets SET status = 'En proceso', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [t.id]);
            await addEvent(ex, { ticketId: t.id, userId: req.user.id, type: 'estado', from: t.status, to: 'En proceso' });
          }
          if (t.technician_id) await notify(ex, t.technician_id, t.id, `${req.user.name} comentó en ${t.code}: ${truncate(d.message, 200)}`);
        } else {
          await notify(ex, t.user_id, t.id, `Nuevo comentario en tu ticket ${t.code}: ${truncate(d.message, 250)}`);
        }
      }
    });
    await audit(db, actorOf(req), 'ticket.comment', 'ticket', t.id, { internal: d.is_internal });
    res.status(201).json({ message: d.is_internal ? 'Nota interna guardada.' : 'Comentario publicado.' });
  }));

  // RF-015: reabrir con motivo obligatorio
  r.post('/tickets/:id/reopen', wrap(async (req, res) => {
    const t = await getVisibleTicket(db, req.user, req.params.id);
    if (!permissions(req.user, t).reopen) throw new ApiError(403, 'No puedes reabrir este ticket.');
    const v = new Validator(req.body);
    v.string('reason', { label: 'El motivo', required: true, min: 10, max: 1000 });
    const d = v.done();
    const conflict = await db.tx(async (ex) => {
      const [u] = await ex.query(
        `UPDATE tickets SET status = 'Reabierto', resolved_at = NULL, closed_at = NULL, closed_by = NULL,
                reopen_count = reopen_count + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = ?`,
        [t.id, t.status]
      );
      if (!u.affectedRows) return true;
      await addEvent(ex, { ticketId: t.id, userId: req.user.id, type: 'reapertura', from: t.status, to: 'Reabierto', detail: d.reason });
      const targets = t.technician_id ? [t.technician_id] : (await ex.query("SELECT id FROM users WHERE role IN ('tecnico','admin') AND active = 1"))[0].map((x) => x.id);
      await notifyMany(ex, [...targets, t.user_id], t.id, `Ticket ${t.code} reabierto por ${req.user.name}: ${truncate(d.reason, 250)}`, req.user.id);
      return false;
    });
    if (conflict) throw new ApiError(409, 'El ticket cambió mientras lo editabas. Recarga e inténtalo de nuevo.');
    await audit(db, actorOf(req), 'ticket.reopen', 'ticket', t.id, { code: t.code });
    res.json({ message: 'Ticket reabierto.' });
  }));

  return r;
};
