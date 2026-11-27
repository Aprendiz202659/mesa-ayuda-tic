'use strict';
const { ApiError } = require('../lib/errors');

function notFoundApi(req, res) {
  res.status(404).json({ error: 'Ruta no encontrada.' });
}

// Manejador global: ningún error llega al cliente con detalles internos ni tumba el proceso.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof ApiError) {
    if (err.retryAfter) res.setHeader('Retry-After', String(err.retryAfter));
    return res.status(err.status).json({ error: err.message, ...(err.fields ? { fields: err.fields } : {}) });
  }
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'El contenido enviado es demasiado grande.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'El cuerpo de la solicitud no es JSON válido.' });
  if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Ya existe un registro con esos datos.' });
  console.error('[error]', req.method, req.originalUrl, err);
  res.status(500).json({ error: 'Ocurrió un error interno. Inténtalo de nuevo.' });
}

module.exports = { notFoundApi, errorHandler };
