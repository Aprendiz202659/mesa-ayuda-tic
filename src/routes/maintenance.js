'use strict';
const express = require('express');
const { wrap } = require('../lib/wrap');
const { Validator } = require('../lib/validate');
const { audit, actorOf } = require('../lib/audit');
const { requireRoles } = require('../middleware/auth');

module.exports = function maintenanceRoutes({ db, auth }) {
  const r = express.Router();

  r.get('/maintenance', auth, requireRoles('tecnico', 'admin', 'lider'), wrap(async (req, res) => {
    const [rows] = await db.query(
      `SELECT m.*, u.name AS technician FROM maintenance m LEFT JOIN users u ON u.id = m.technician_id
        ORDER BY m.created_at DESC, m.id DESC LIMIT 200`
    );
    res.json(rows);
  }));

  r.post('/maintenance', auth, requireRoles('tecnico', 'admin'), wrap(async (req, res) => {
    const v = new Validator(req.body);
    v.enum('kind', ['Preventivo', 'Correctivo'], { label: 'El tipo', required: true })
      .string('equipment', { label: 'El equipo', required: true, max: 160 })
      .string('inventory_code', { label: 'El código de inventario', max: 100, def: '' })
      .string('department', { label: 'El área', max: 120, def: '' })
      .string('responsible', { label: 'El responsable', max: 120, def: '' })
      .date('scheduled_date', { label: 'La fecha programada' })
      .date('next_date', { label: 'La próxima fecha' })
      .string('description', { label: 'La descripción', max: 3000, def: '' })
      .string('diagnosis', { label: 'El diagnóstico', max: 3000, def: '' })
      .string('procedure_done', { label: 'El procedimiento', max: 3000, def: '' })
      .string('result', { label: 'El resultado', max: 3000, def: '' });
    const d = v.done();
    const [ins] = await db.query(
      `INSERT INTO maintenance (kind,equipment,inventory_code,department,responsible,technician_id,scheduled_date,description,diagnosis,procedure_done,result,next_date)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [d.kind, d.equipment, d.inventory_code, d.department, d.responsible, req.user.id, d.scheduled_date || null, d.description, d.diagnosis, d.procedure_done, d.result, d.next_date || null]
    );
    await audit(db, actorOf(req), 'maintenance.create', 'maintenance', ins.insertId, { equipment: d.equipment });
    res.status(201).json({ message: 'Mantenimiento registrado.', id: ins.insertId });
  }));

  return r;
};
