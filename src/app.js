'use strict';
const express = require('express');
const path = require('path');
const { securityHeaders } = require('./middleware/security');
const { makeAuth } = require('./middleware/auth');
const { errorHandler, notFoundApi } = require('./middleware/errors');

function createApp({ db, config }) {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);
  app.use(securityHeaders(config));

  // Límite pequeño para JSON normal; más amplio solo para subir adjuntos (base64 pesa ~1,37x).
  const small = express.json({ limit: '100kb' });
  const big = express.json({ limit: `${Math.ceil(config.maxUploadMb * 1.4) + 1}mb` });
  app.use((req, res, next) =>
    req.method === 'POST' && /^\/api\/tickets\/\d+\/attachments$/.test(req.path) ? big(req, res, next) : small(req, res, next)
  );
  app.use('/api', (req, res, next) => (res.set('Cache-Control', 'no-store'), next()));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.get('/api/health', async (req, res) => {
    try {
      await db.query('SELECT 1');
      res.json({ ok: true });
    } catch (e) {
      console.error('[health] base de datos no disponible:', e.message);
      res.status(503).json({ ok: false }); // sin detalles internos
    }
  });

  const auth = makeAuth({ db, config });
  const deps = { db, config, auth };
  for (const name of ['auth', 'users', 'catalog', 'tickets', 'attachments', 'notifications', 'reports', 'audit', 'maintenance']) {
    app.use('/api', require(`./routes/${name}`)(deps));
  }
  app.use('/api', notFoundApi);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
