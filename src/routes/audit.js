'use strict';
const express = require('express');
const { wrap } = require('../lib/wrap');
const { pageParams } = require('../lib/paging');
const { rangeFromQuery } = require('../lib/time');
const { requireRoles } = require('../middleware/auth');

module.exports = function auditRoutes({ db, config, auth }) {
  const r = express.Router();
  r.get('/audit', auth, requireRoles('admin'), wrap(async (req, res) => {
    const where = [];
    const params = [];
    if (req.query.action) (where.push('a.action LIKE ?'), params.push(`%${String(req.query.action).slice(0, 60)}%`));
    if (/^\d+$/.test(String(req.query.user_id || ''))) (where.push('a.user_id = ?'), params.push(Number(req.query.user_id)));
    if (req.query.from || req.query.to) {
      const { start, end } = rangeFromQuery(req.query, config.tzOffsetMinutes, { defaultDays: 36500, openEnd: true });
      where.push('a.created_at >= ? AND a.created_at < ?');
      params.push(start, end);
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const { page, pageSize, offset } = pageParams(req.query, { def: 30 });
    const [[cnt]] = await db.query(`SELECT COUNT(*) AS total FROM audit_log a ${w}`, params);
    const [items] = await db.query(
      `SELECT a.id, a.action, a.entity, a.entity_id, a.detail, a.ip, a.created_at, a.user_id, u.name AS user_name
         FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ${w}
        ORDER BY a.created_at DESC, a.id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );
    res.json({ items, total: cnt.total, page, pageSize });
  }));
  return r;
};
