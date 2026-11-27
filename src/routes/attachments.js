'use strict';
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ApiError } = require('../lib/errors');
const { wrap } = require('../lib/wrap');
const { audit, actorOf } = require('../lib/audit');
const { addEvent } = require('../lib/events');
const { permissions, canView } = require('../lib/perms');
const { getVisibleTicket, loadTicket } = require('../lib/tickets');

// RN-010: solo estos tipos. El tipo se decide por la extensión y se confirma con los primeros bytes del archivo.
const ALLOWED = {
  pdf: { mime: 'application/pdf', magic: [Buffer.from('%PDF')] },
  png: { mime: 'image/png', magic: [Buffer.from([0x89, 0x50, 0x4e, 0x47])] },
  jpg: { mime: 'image/jpeg', magic: [Buffer.from([0xff, 0xd8, 0xff])] },
  jpeg: { mime: 'image/jpeg', magic: [Buffer.from([0xff, 0xd8, 0xff])] },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: [Buffer.from('PK')] },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', magic: [Buffer.from('PK')] },
  txt: { mime: 'text/plain; charset=utf-8', text: true },
  log: { mime: 'text/plain; charset=utf-8', text: true },
  csv: { mime: 'text/csv; charset=utf-8', text: true }
};

module.exports = attachmentRoutes;
module.exports.ALLOWED_EXTENSIONS = Object.keys(ALLOWED);

function attachmentRoutes({ db, config, auth }) {
  const r = express.Router();
  const maxBytes = config.maxUploadMb * 1024 * 1024;

  // RF-006: el cliente envía el archivo en base64 dentro de un JSON (sin dependencias extra).
  r.post('/tickets/:id/attachments', auth, wrap(async (req, res) => {
    const t = await getVisibleTicket(db, req.user, req.params.id);
    if (!permissions(req.user, t).attach) throw new ApiError(409, 'El ticket está cerrado. Reábrelo para adjuntar archivos.');
    const b = req.body || {};
    if (typeof b.filename !== 'string' || typeof b.data !== 'string' || !b.filename.trim() || !b.data) {
      throw new ApiError(400, 'Selecciona un archivo para adjuntar.');
    }
    const original = path.basename(b.filename.replace(/\\/g, '/')).replace(/[\u0000-\u001f<>:"|?*]/g, '_').slice(0, 200);
    const ext = (path.extname(original).slice(1) || '').toLowerCase();
    const rule = ALLOWED[ext];
    if (!rule) throw new ApiError(400, `Tipo de archivo no permitido. Permitidos: ${Object.keys(ALLOWED).join(', ')}.`);
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b.data)) throw new ApiError(400, 'El archivo recibido no es válido.');
    const buf = Buffer.from(b.data, 'base64');
    if (!buf.length) throw new ApiError(400, 'El archivo está vacío.');
    if (buf.length > maxBytes) throw new ApiError(413, `El archivo supera el máximo de ${config.maxUploadMb} MB.`);
    if (rule.magic && !rule.magic.some((m) => buf.subarray(0, m.length).equals(m))) {
      throw new ApiError(400, 'El contenido del archivo no coincide con su extensión.');
    }
    if (rule.text && buf.includes(0)) throw new ApiError(400, 'El contenido del archivo no coincide con su extensión.');
    const [[cnt]] = await db.query('SELECT COUNT(*) AS n FROM attachments WHERE ticket_id = ?', [t.id]);
    if (cnt.n >= config.maxAttachmentsPerTicket) {
      throw new ApiError(409, `Un ticket admite máximo ${config.maxAttachmentsPerTicket} adjuntos.`);
    }
    await fs.promises.mkdir(config.uploadDir, { recursive: true });
    const stored = `${crypto.randomUUID()}.${ext}`;
    await fs.promises.writeFile(path.join(config.uploadDir, stored), buf, { flag: 'wx' });
    let id;
    try {
      id = await db.tx(async (ex) => {
        const [ins] = await ex.query(
          'INSERT INTO attachments (ticket_id,uploaded_by,original_name,stored_name,mime,size) VALUES (?,?,?,?,?,?)',
          [t.id, req.user.id, original, stored, rule.mime, buf.length]
        );
        await addEvent(ex, { ticketId: t.id, userId: req.user.id, type: 'adjunto', detail: original });
        return ins.insertId;
      });
    } catch (e) {
      await fs.promises.unlink(path.join(config.uploadDir, stored)).catch(() => {});
      throw e;
    }
    await audit(db, actorOf(req), 'attachment.upload', 'ticket', t.id, { name: original, size: buf.length });
    res.status(201).json({ message: 'Archivo adjuntado.', id });
  }));

  r.get('/attachments/:id/download', auth, wrap(async (req, res) => {
    const [rows] = await db.query('SELECT id,ticket_id,original_name,stored_name,mime FROM attachments WHERE id = ?', [Number(req.params.id)]);
    const a = rows[0];
    const t = a ? await loadTicket(db, a.ticket_id) : null;
    if (!a || !t || !canView(req.user, t)) throw new ApiError(404, 'Archivo no encontrado.');
    const file = path.join(config.uploadDir, path.basename(a.stored_name));
    if (!fs.existsSync(file)) throw new ApiError(404, 'El archivo ya no está disponible en el servidor.');
    res.setHeader('Content-Type', a.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(a.original_name)}`);
    fs.createReadStream(file).pipe(res);
  }));

  return r;
}
