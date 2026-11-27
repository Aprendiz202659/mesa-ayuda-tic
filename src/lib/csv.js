'use strict';
// CSV para Excel en configuración regional española: separador ";" y BOM UTF-8 para las tildes.
// Se neutralizan celdas que empiezan por = + - @ (inyección de fórmulas).
function cell(v) {
  if (v === null || v === undefined) return '';
  let s = typeof v === 'number' ? String(v).replace('.', ',') : String(v);
  if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[;"\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}
function toCsv(headers, rows) {
  const lines = [headers.map(cell).join(';')];
  for (const r of rows) lines.push(r.map(cell).join(';'));
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
module.exports = { toCsv };
