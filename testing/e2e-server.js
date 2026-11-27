'use strict';
// Servidor de pruebas para el navegador: la app real + SQLite en memoria + usuarios de ejemplo. NO es para producción.
const bcrypt = require('bcryptjs');
const { SqlitePool } = require('./sqlite-helpers');
const { makeDb } = require('../src/db');
const { loadConfig } = require('../src/config');
const { createApp } = require('../src/app');
const { seedDefaults } = require('../src/seed');
(async () => {
  const db = makeDb(new SqlitePool());
  await seedDefaults(db);
  const config = { ...loadConfig({ NODE_ENV: 'test', JWT_SECRET: 'e'.repeat(40), SUPPORT_PHONE: process.env.SUPPORT_PHONE, SUPPORT_EMAIL: process.env.SUPPORT_EMAIL }), uploadDir: require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'e2e-')), maxUploadMb: 5 };
  const h = bcrypt.hashSync('Clave1234', 4);
  for (const [n, u, r] of [['Ana Admin', 'admin', 'admin'], ['Tomás Técnico', 'tecnico', 'tecnico'], ['Lucía Líder', 'lider', 'lider']]) {
    await db.query('INSERT INTO users (name,username,password,role,department) VALUES (?,?,?,?,?)', [n, u, h, r, 'TIC']);
  }
  if (process.env.DEMO) await require('./demo-seed')(db, h);
  createApp({ db, config }).listen(4100, '127.0.0.1', () => console.log('e2e listo en 4100'));
})();
