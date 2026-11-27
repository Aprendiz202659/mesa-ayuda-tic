'use strict';
// Copia de seguridad: base de datos (mysqldump) + carpeta uploads/ (adjuntos).
// Uso:  npm run respaldo
// Crea  <BACKUP_DIR>/AAAA-MM-DD_HHMM/{mesa_ayuda_tic.sql, uploads/}  y borra las copias de más de BACKUP_DAYS días.
const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const env = process.env;
const isWin = process.platform === 'win32';
const root = path.join(__dirname, '..');
const backupDir = path.resolve(env.BACKUP_DIR || (isWin ? 'C:\\Respaldos\\MesaAyudaTIC' : path.join(root, 'respaldos')));
const keepDays = Math.max(1, Number(env.BACKUP_DAYS) || 30);
const db = {
  host: env.DB_HOST || 'localhost', port: String(env.DB_PORT || 3306),
  user: env.DB_USER || 'root', password: env.DB_PASSWORD || '', name: env.DB_NAME || 'mesa_ayuda_tic'
};
const uploadDir = path.resolve(env.UPLOAD_DIR || path.join(root, 'uploads'));

function findDump() {
  if (env.MYSQLDUMP_PATH) return env.MYSQLDUMP_PATH;
  const candidates = isWin
    ? ['C:\\xampp\\mysql\\bin\\mysqldump.exe', 'C:\\Program Files\\MySQL\\MySQL Server 8.4\\bin\\mysqldump.exe', 'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysqldump.exe']
    : [];
  return candidates.find((c) => fs.existsSync(c)) || 'mysqldump';
}

const now = new Date();
const p2 = (n) => String(n).padStart(2, '0');
const stamp = `${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())}_${p2(now.getHours())}${p2(now.getMinutes())}`;
// Si ya hay una copia de este mismo minuto, se usa otra carpeta (nunca se pisa ni se borra una copia buena).
let target = path.join(backupDir, stamp);
for (let i = 2; fs.existsSync(target); i++) target = path.join(backupDir, `${stamp}-${i}`);

try {
  fs.mkdirSync(target, { recursive: true });
  const sqlFile = path.join(target, `${db.name}.sql`);
  const dump = findDump();
  // La contraseña va por variable de entorno (MYSQL_PWD), no en la línea de comandos.
  const r = spawnSync(dump, [
    `--host=${db.host}`, `--port=${db.port}`, `--user=${db.user}`,
    '--single-transaction', '--default-character-set=utf8mb4', '--add-drop-table',
    `--result-file=${sqlFile}`, db.name
  ], { env: { ...process.env, MYSQL_PWD: db.password }, encoding: 'utf8' });
  if (r.error) throw new Error(`No se pudo ejecutar mysqldump (${dump}): ${r.error.message}. Indica la ruta en MYSQLDUMP_PATH del .env.`);
  if (r.status !== 0) throw new Error(`mysqldump falló: ${(r.stderr || '').trim()}`);
  const sql = fs.readFileSync(sqlFile, 'utf8');
  if (!/CREATE TABLE `?tickets`?/i.test(sql)) throw new Error('El respaldo de la base quedó incompleto (no contiene la tabla tickets).');

  let files = 0;
  if (fs.existsSync(uploadDir)) {
    fs.cpSync(uploadDir, path.join(target, 'uploads'), { recursive: true });
    const count = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(path.join(d, e.name)) : 1), 0);
    files = count(path.join(target, 'uploads'));
  }

  // Limpieza de copias viejas (solo carpetas con el formato de fecha de este script).
  const limit = Date.now() - keepDays * 86400000;
  let removed = 0;
  for (const e of fs.readdirSync(backupDir, { withFileTypes: true })) {
    const m = /^(\d{4})-(\d{2})-(\d{2})_\d{4}(-\d+)?$/.exec(e.name);
    if (!e.isDirectory() || !m || path.join(backupDir, e.name) === target) continue;
    if (new Date(+m[1], +m[2] - 1, +m[3]).getTime() < limit) {
      fs.rmSync(path.join(backupDir, e.name), { recursive: true, force: true });
      removed++;
    }
  }
  const mb = (fs.statSync(sqlFile).size / 1048576).toFixed(2);
  console.log(`[${now.toLocaleString('es-CO')}] Respaldo OK en ${target} (base: ${mb} MB, adjuntos: ${files} archivos, copias viejas borradas: ${removed}).`);
} catch (e) {
  console.error(`[${now.toLocaleString('es-CO')}] ERROR en el respaldo: ${e.message}`);
  try { fs.rmSync(target, { recursive: true, force: true }); } catch (_) { /* nada */ }
  process.exit(1);
}
