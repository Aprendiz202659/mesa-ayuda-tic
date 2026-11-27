'use strict';
require('dotenv').config();
const fs = require('fs');
const { loadConfig } = require('./src/config');
const { createPool, makeDb, describeDbError } = require('./src/db');
const { createApp } = require('./src/app');
const { seedDefaults } = require('./src/seed');
const { migrate } = require('./src/migrate');

async function main() {
  const config = loadConfig();
  const db = makeDb(createPool(config.db));
  try {
    await db.query('SELECT 1'); // falla rápido y con mensaje claro si MySQL no responde
  } catch (e) {
    throw new Error(describeDbError(e, config.db));
  }
  await migrate(db);
  await seedDefaults(db);
  fs.mkdirSync(config.uploadDir, { recursive: true });
  const app = createApp({ db, config });
  app.listen(config.port, () => console.log(`Mesa de Ayuda TIC en http://localhost:${config.port}`));
}

// Red de seguridad: se registra el error pero el servicio no se cae por una petición defectuosa.
process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));
process.on('uncaughtException', (e) => console.error('[uncaughtException]', e));

main().catch((e) => {
  console.error('No se pudo iniciar:', e.message || String(e));
  process.exit(1);
});
