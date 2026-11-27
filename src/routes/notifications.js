'use strict';
const express = require('express');
const { wrap } = require('../lib/wrap');
const { ApiError } = require('../lib/errors');

module.exports = function notificationRoutes({ db, auth }) {
  const r = express.Router();

  r.get('/notifications', auth, wrap(async (req, res) => {
    const [items] = await db.query(
      `SELECT n.id, n.ticket_id, n.message, n.is_read, n.created_at, t.code AS ticket_code
         FROM notifications n JOIN tickets t ON t.id = n.ticket_id
        WHERE n.user_id = ? ORDER BY n.created_at DESC, n.id DESC LIMIT 100`,
      [req.user.id]
    );
    res.json(items);
  }));

  r.get('/notifications/unread-count', auth, wrap(async (req, res) => {
    const [[row]] = await db.query('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0', [req.user.id]);
    res.json({ unread: row.n });
  }));

  r.post('/notifications/read-all', auth, wrap(async (req, res) => {
    await db.query('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0', [req.user.id]);
    res.json({ message: 'Notificaciones marcadas como leídas.' });
  }));

  r.patch('/notifications/:id/read', auth, wrap(async (req, res) => {
    const [u] = await db.query('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [Number(req.params.id), req.user.id]);
    if (!u.affectedRows) throw new ApiError(404, 'Notificación no encontrada.');
    res.json({ message: 'Notificación leída.' });
  }));

  return r;
};
