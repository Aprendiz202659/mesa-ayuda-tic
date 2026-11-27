'use strict';
const express = require('express');
const { wrap } = require('../lib/wrap');
const { audit, actorOf } = require('../lib/audit');
const { requireRoles } = require('../middleware/auth');
const { rangeFromQuery, hoursBetween, formatLocal, asDate } = require('../lib/time');
const { visibility } = require('../lib/perms');
const { STATUSES, OPEN_STATUSES } = require('../lib/tickets');
const { toCsv } = require('../lib/csv');

const round1 = (n) => Math.round(n * 10) / 10;
function timeStats(values) {
  const v = values.filter((x) => x !== null && x >= 0).sort((a, b) => a - b);
  if (!v.length) return { count: 0, avg: null, median: null, max: null };
  const mid = Math.floor(v.length / 2);
  return {
    count: v.length,
    avg: round1(v.reduce((s, x) => s + x, 0) / v.length),
    median: round1(v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2),
    max: round1(v[v.length - 1])
  };
}
function countBy(rows, fn) {
  const m = new Map();
  for (const r of rows) {
    const k = fn(r);
    m.set(k, (m.get(k) || 0) + 1);
  }
  return [...m.entries()].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

module.exports = function reportRoutes({ db, config, auth }) {
  const r = express.Router();
  const tz = config.tzOffsetMinutes;

  async function periodRows(range) {
    const [rows] = await db.query(
      `SELECT t.id, t.code, t.title, t.status, t.created_at, t.assigned_at, t.resolved_at, t.closed_at,
              c.name AS category, sc.name AS subcategory, p.name AS priority, p.level AS priority_level,
              u.name AS requester, tech.name AS technician
         FROM tickets t JOIN users u ON u.id = t.user_id JOIN categories c ON c.id = t.category_id
         JOIN categories sc ON sc.id = t.subcategory_id JOIN priorities p ON p.id = t.priority_id
         LEFT JOIN users tech ON tech.id = t.technician_id
        WHERE t.created_at >= ? AND t.created_at < ? ORDER BY t.created_at ASC LIMIT 20000`,
      [range.start, range.end]
    );
    return rows;
  }
  const endOf = (t) => t.resolved_at || t.closed_at;

  // Tablero rápido (RF-030). Respeta permisos: cada rol cuenta solo lo que puede ver.
  r.get('/stats', auth, wrap(async (req, res) => {
    const vis = visibility(req.user);
    const [byStatus] = await db.query(`SELECT t.status AS name, COUNT(*) AS total FROM tickets t WHERE ${vis.sql} GROUP BY t.status`, vis.params);
    const [[unassigned]] = await db.query(`SELECT COUNT(*) AS n FROM tickets t WHERE ${vis.sql} AND t.technician_id IS NULL AND t.status IN (?)`, [...vis.params, OPEN_STATUSES]);
    const [[mine]] = await db.query('SELECT COUNT(*) AS n FROM tickets t WHERE t.technician_id = ? AND t.status IN (?)', [req.user.id, OPEN_STATUSES]);
    const out = {
      byStatus: STATUSES.map((s) => ({ name: s, total: (byStatus.find((x) => x.name === s) || { total: 0 }).total })),
      total: byStatus.reduce((s, x) => s + x.total, 0),
      open: byStatus.filter((x) => OPEN_STATUSES.includes(x.name)).reduce((s, x) => s + x.total, 0),
      unassigned: unassigned.n,
      mine: mine.n
    };
    if (req.user.role === 'solicitante') {
      // Tiempo medio de resolución de SUS solicitudes y su tendencia: últimos 30 días frente a los 30 anteriores.
      const [done] = await db.query(
        `SELECT t.created_at, t.resolved_at, t.closed_at FROM tickets t
          WHERE ${vis.sql} AND COALESCE(t.resolved_at, t.closed_at) IS NOT NULL ORDER BY t.created_at DESC LIMIT 1000`, vis.params);
      const items = done
        .map((r) => ({ end: asDate(r.resolved_at || r.closed_at), h: hoursBetween(r.created_at, r.resolved_at || r.closed_at) }))
        .filter((x) => x.h !== null && x.h >= 0);
      const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
      const now = Date.now();
      const cur = avg(items.filter((x) => x.end >= now - 30 * 864e5).map((x) => x.h));
      const prev = avg(items.filter((x) => x.end >= now - 60 * 864e5 && x.end < now - 30 * 864e5).map((x) => x.h));
      const all = avg(items.map((x) => x.h));
      out.resolution = {
        count: items.length,
        avgHours: all === null ? null : round1(all),
        trendPct: cur !== null && prev !== null && prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null
      };
    }
    if (req.user.role !== 'solicitante') {
      const [byCategory] = await db.query(
        `SELECT c.name AS name, COUNT(*) AS total FROM tickets t JOIN categories c ON c.id = t.category_id
          WHERE ${vis.sql} GROUP BY c.name ORDER BY total DESC LIMIT 8`, vis.params);
      out.byCategory = byCategory;
    }
    res.json(out);
  }));

  // RF-020 / RF-021 / RF-022: resumen del periodo (líder y administrador)
  r.get('/reports/summary', auth, requireRoles('lider', 'admin'), wrap(async (req, res) => {
    const range = rangeFromQuery(req.query, tz);
    const rows = await periodRows(range);
    const byStatus = STATUSES.map((s) => ({ name: s, total: rows.filter((x) => x.status === s).length }));
    const byTech = countBy(rows, (x) => x.technician || 'Sin asignar').map((x) => ({
      ...x,
      resolved: rows.filter((r2) => (r2.technician || 'Sin asignar') === x.name && endOf(r2)).length
    }));
    res.json({
      period: { from: range.from, to: range.to },
      total: rows.length,
      byStatus,
      byCategory: countBy(rows, (x) => x.category),
      byPriority: countBy(rows, (x) => x.priority),
      topSubcategories: countBy(rows, (x) => `${x.category} / ${x.subcategory}`).slice(0, 10),
      byTechnician: byTech,
      times: {
        hoursToAssign: timeStats(rows.map((x) => hoursBetween(x.created_at, x.assigned_at))),
        hoursToResolve: timeStats(rows.map((x) => hoursBetween(x.created_at, endOf(x))))
      }
    });
  }));

  // RF-023: exportación CSV
  r.get('/reports/export', auth, requireRoles('lider', 'admin'), wrap(async (req, res) => {
    const type = String(req.query.type || 'tickets');
    const range = rangeFromQuery(req.query, tz);
    const rows = await periodRows(range);
    const f = (v) => formatLocal(v, tz);
    let headers;
    let data;
    if (type === 'status') {
      headers = ['Estado', 'Total'];
      data = STATUSES.map((s) => [s, rows.filter((x) => x.status === s).length]);
    } else if (type === 'category') {
      headers = ['Categoría', 'Tipo de requerimiento', 'Total'];
      const m = countBy(rows, (x) => `${x.category}\u0000${x.subcategory}`);
      data = m.map((x) => [...x.name.split('\u0000'), x.total]);
    } else if (type === 'times') {
      headers = ['Código', 'Creado', 'Asignado', 'Resuelto o cerrado', 'Horas hasta asignación', 'Horas hasta resolución'];
      data = rows.map((x) => {
        const a = hoursBetween(x.created_at, x.assigned_at);
        const s = hoursBetween(x.created_at, endOf(x));
        return [x.code, f(x.created_at), f(x.assigned_at), f(endOf(x)), a === null ? '' : round1(a), s === null ? '' : round1(s)];
      });
    } else {
      headers = ['Código', 'Título', 'Categoría', 'Tipo de requerimiento', 'Prioridad', 'Estado', 'Solicitante', 'Técnico', 'Creado', 'Asignado', 'Resuelto o cerrado'];
      data = rows.map((x) => [x.code, x.title, x.category, x.subcategory, x.priority, x.status, x.requester, x.technician || '', f(x.created_at), f(x.assigned_at), f(endOf(x))]);
    }
    await audit(db, actorOf(req), 'report.export', 'report', undefined, { type, from: range.from, to: range.to, rows: data.length });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="reporte-${type.replace(/[^a-z]/g, '')}-${range.from}_${range.to}.csv"`);
    res.send(toCsv(headers, data));
  }));

  return r;
};
