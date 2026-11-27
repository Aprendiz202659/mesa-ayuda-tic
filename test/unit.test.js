'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { suggestPriority } = require('../src/lib/priority');
const { rangeFromQuery, formatLocal } = require('../src/lib/time');
const { toCsv } = require('../src/lib/csv');
const { Validator, passwordProblem } = require('../src/lib/validate');
const { loadConfig } = require('../src/config');

const P4 = [1, 2, 3, 4].map((level) => ({ id: level, name: 'P' + level, level }));

test('prioridad sugerida con 1, 2 y 4 niveles activos', () => {
  assert.equal(suggestPriority('Bajo', 'Baja', P4).level, 1);
  assert.equal(suggestPriority('Alto', 'Alta', P4).level, 4);
  assert.equal(suggestPriority('Alto', 'Alta', [P4[0]]).level, 1);
  assert.equal(suggestPriority('Alto', 'Alta', P4.slice(0, 2)).level, 2);
  assert.equal(suggestPriority('Bajo', 'Baja', P4.slice(0, 2)).level, 1);
});

test('corte de fechas en hora de Colombia (UTC-5)', () => {
  const r = rangeFromQuery({ from: '2026-11-01', to: '2026-11-30' }, -300);
  assert.equal(r.start.toISOString(), '2026-11-01T05:00:00.000Z');
  assert.equal(r.end.toISOString(), '2026-12-01T05:00:00.000Z');
  // 8:00 p. m. del 30 de nov en Bogotá = 01:00 UTC del 1 de dic: debe contar dentro de noviembre
  const t = new Date('2026-12-01T01:00:00Z');
  assert.ok(t >= r.start && t < r.end);
  assert.equal(formatLocal(t, -300), '2026-11-30 20:00');
});

test('CSV: separador ;, comillas y fórmulas neutralizadas', () => {
  const out = toCsv(['a', 'b'], [['x;y', '=1+1'], ['dice "hola"', 2.5]]);
  assert.ok(out.startsWith('\uFEFF'));
  assert.ok(out.includes('"x;y";\'=1+1'));
  assert.ok(out.includes('"dice ""hola""";2,5'));
});

test('validador: tipos incorrectos no lanzan excepciones', () => {
  const v = new Validator({ a: 123, b: ['x'], c: { z: 1 }, n: '12abc' });
  v.string('a', { required: true }).string('b', { required: true }).enum('c', ['x']).int('n');
  assert.throws(() => v.done(), (e) => e.status === 400 && Boolean(e.fields.a && e.fields.b && e.fields.c && e.fields.n));
  assert.throws(() => new Validator(null).string('q', { required: true }).done());
});

test('política de contraseñas', () => {
  assert.ok(passwordProblem('corta1'));
  assert.ok(passwordProblem('sololetrasaqui'));
  assert.ok(passwordProblem('1234567890'));
  assert.ok(passwordProblem('a1' + 'x'.repeat(80)));
  assert.equal(passwordProblem('Segura123'), null);
});

test('config: exige JWT_SECRET fuerte fuera de pruebas', () => {
  assert.throws(() => loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'corta' }), /JWT_SECRET/);
  assert.throws(() => loadConfig({ JWT_SECRET: '' }), /JWT_SECRET/);
  assert.equal(loadConfig({ JWT_SECRET: 'a'.repeat(32) }).sessionHours, 12);
});

test('migración: usuario a partir del correo (tildes, duplicados, muy corto)', () => {
  const { usernameFromEmail } = require('../src/migrate');
  const taken = new Set();
  assert.equal(usernameFromEmail('José.Peña@empresa.com', taken), 'jose.pena');
  assert.equal(usernameFromEmail('jose.pena@otra.com', taken), 'jose.pena2');
  assert.equal(usernameFromEmail('a@b.co', taken), 'ausuario');
  assert.equal(usernameFromEmail('juan+tic@x.co', taken), 'juantic');
});

test('validación de nombre de usuario', () => {
  const { Validator } = require('../src/lib/validate');
  assert.equal(new Validator({ u: '  Juan.Perez ' }).username('u').done().u, 'juan.perez');
  for (const bad of ['ju', 'juan perez', 'josé', 'x'.repeat(31), 123]) {
    assert.throws(() => new Validator({ u: bad }).username('u').done(), String(bad));
  }
});
