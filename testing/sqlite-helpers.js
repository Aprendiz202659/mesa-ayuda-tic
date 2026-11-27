'use strict';
// Entorno de pruebas: la API real corriendo contra SQLite en memoria (node:sqlite, Node >= 22.5).
// El esquema se genera a partir de database.sql, así que no puede quedar desactualizado.
// LIMITACIÓN: valida la lógica de la aplicación, no la sintaxis específica de MySQL.
const fs = require('fs');
const os = require('os');
const path = require('path');
const bcrypt = require('bcryptjs');
const { DatabaseSync } = require('node:sqlite');
const { makeDb } = require('../src/db');
const { loadConfig } = require('../src/config');
const { createApp } = require('../src/app');
const { seedDefaults } = require('../src/seed');

const pad = (n) => String(n).padStart(2, '0');
const toSql = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;

function mysqlToSqliteDdl(sql) {
  return sql
    .split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
    .split(';').map((s) => s.trim()).filter(Boolean)
    .filter((s) => !/^(CREATE DATABASE|USE)\b/i.test(s))
    .map((s) =>
      s.replace(/INT AUTO_INCREMENT PRIMARY KEY/g, 'INTEGER PRIMARY KEY AUTOINCREMENT')
        .replace(/ENUM\([^)]*\)/g, 'TEXT')
        .replace(/TINYINT\(1\)/g, 'INTEGER')
        .replace(/ ON UPDATE CURRENT_TIMESTAMP/g, '')
        .replace(/UNIQUE KEY \w+ \(/g, 'UNIQUE (')
        .split('\n').filter((l) => !/^\s*(INDEX|KEY)\b/.test(l)).join('\n')
        .replace(/,\s*\)/g, '\n)')
    );
}

class SqlitePool {
  constructor() {
    this.db = new DatabaseSync(':memory:');
    this.db.exec('PRAGMA foreign_keys = ON');
    const ddl = fs.readFileSync(path.join(__dirname, '..', 'database.sql'), 'utf8');
    for (const stmt of mysqlToSqliteDdl(ddl)) this.db.exec(stmt);
  }
  async query(sql, params = []) {
    const out = [];
    const flat = [];
    let i = 0;
    const text = sql.replace(/\?/g, () => {
      const p = params[i++];
      if (Array.isArray(p)) { flat.push(...p.map(norm)); return p.length ? p.map(() => '?').join(',') : 'NULL'; }
      flat.push(norm(p));
      return '?';
    });
    void out;
    try {
      const st = this.db.prepare(text);
      if (/^\s*(select|with)\b/i.test(text)) return [st.all(...flat).map((r) => ({ ...r })), []];
      const r = st.run(...flat);
      return [{ insertId: Number(r.lastInsertRowid), affectedRows: Number(r.changes) }, []];
    } catch (e) {
      if (/UNIQUE constraint failed/.test(e.message)) e.code = 'ER_DUP_ENTRY';
      throw e;
    }
  }
  async getConnection() {
    return {
      query: (s, p) => this.query(s, p),
      beginTransaction: async () => this.db.exec('BEGIN'),
      commit: async () => this.db.exec('COMMIT'),
      rollback: async () => this.db.exec('ROLLBACK'),
      release() {}
    };
  }
  async end() {}
}
function norm(p) {
  if (p instanceof Date) return toSql(p);
  if (typeof p === 'boolean') return p ? 1 : 0;
  return p === undefined ? null : p;
}

async function setup(overrides = {}) {
  const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-up-'));
  const config = { ...loadConfig({ NODE_ENV: 'test', JWT_SECRET: 't'.repeat(40) }), uploadDir, maxUploadMb: 1, ...overrides };
  const db = makeDb(new SqlitePool());
  await seedDefaults(db);
  const app = createApp({ db, config });
  const server = await new Promise((res) => { const s = app.listen(0, '127.0.0.1', () => res(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;

  async function api(method, url, { token, body, rawBody } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined || rawBody !== undefined) headers['Content-Type'] = 'application/json';
    const r = await fetch(base + url, { method, headers, body: rawBody !== undefined ? rawBody : body !== undefined ? JSON.stringify(body) : undefined });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch (_) { /* no es JSON */ }
    return { status: r.status, body: json, text, headers: r.headers };
  }
  // Si no se indica username, se usa la parte del correo antes de la "@" (sol1@x.co → sol1).
  const toUsername = (s) => String(s).split('@')[0].toLowerCase();
  async function addUser({ name, email = null, username, role = 'solicitante', password = 'Clave1234', active = 1, department = 'Contabilidad' }) {
    const [r] = await db.query('INSERT INTO users (name,username,email,password,role,active,department) VALUES (?,?,?,?,?,?,?)',
      [name, username || toUsername(email), email, bcrypt.hashSync(password, 4), role, active, department]);
    return r.insertId;
  }
  async function login(user, password = 'Clave1234') {
    const r = await api('POST', '/api/login', { body: { username: toUsername(user), password } });
    if (r.status !== 200) throw new Error(`login falló ${r.status}: ${r.text}`);
    return r.body.token;
  }
  async function catalog(token) {
    const c = (await api('GET', '/api/catalog', { token })).body;
    const cat = c.categories[0];
    return { cat, sub: cat.children[0], priorities: c.priorities };
  }
  async function newTicket(token, extra = {}) {
    const { cat, sub } = await catalog(token);
    const r = await api('POST', '/api/tickets', {
      token,
      body: { title: 'No tengo internet en mi puesto', description: 'Desde esta mañana no navega el computador.', category_id: cat.id, subcategory_id: sub.id, ...extra }
    });
    return r;
  }
  const close = () => new Promise((res) => server.close(res));
  return { db, config, api, addUser, login, catalog, newTicket, close, base };
}

module.exports = { setup, toSql, SqlitePool };
