'use strict';
const { ApiError } = require('./errors');
const { isIsoDate } = require('./validate');

const pad = (n) => String(n).padStart(2, '0');

// Acepta Date (mysql2) o 'YYYY-MM-DD HH:MM:SS' en UTC (otros drivers).
function asDate(v) {
  if (!v) return null;
  if (v instanceof Date) return v;
  const d = new Date(String(v).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(v)) ? '' : 'Z'));
  return Number.isNaN(d.getTime()) ? null : d;
}

// Medianoche local (según desplazamiento en minutos, p. ej. -300 para Colombia) expresada como Date UTC.
function localDayStartUtc(dateStr, offsetMin) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) - offsetMin * 60000);
}

// Devuelve {start, end} con end EXCLUSIVO. Si no se envían fechas, usa los últimos 30 días.
function rangeFromQuery(q, offsetMin, { defaultDays = 30, openEnd = false } = {}) {
  const from = q.from ? String(q.from) : null;
  const to = q.to ? String(q.to) : null;
  if ((from && !isIsoDate(from)) || (to && !isIsoDate(to))) {
    throw new ApiError(400, 'Las fechas deben tener formato AAAA-MM-DD.');
  }
  const now = new Date();
  const localNow = new Date(now.getTime() + offsetMin * 60000);
  const todayStr = `${localNow.getUTCFullYear()}-${pad(localNow.getUTCMonth() + 1)}-${pad(localNow.getUTCDate())}`;
  const toStr = to || todayStr;
  // Con openEnd (filtros de listas) "sin fecha final" significa sin límite superior, no "hasta hoy".
  const end = !to && openEnd ? new Date('2200-01-01T00:00:00Z') : new Date(localDayStartUtc(toStr, offsetMin).getTime() + 86400000);
  let start;
  if (from) start = localDayStartUtc(from, offsetMin);
  else start = new Date(end.getTime() - defaultDays * 86400000);
  if (start >= end) throw new ApiError(400, 'La fecha inicial debe ser anterior a la final.');
  const fromStr = from || ymdLocal(start, offsetMin);
  return { start, end, from: fromStr, to: toStr };
}

function ymdLocal(date, offsetMin) {
  const l = new Date(date.getTime() + offsetMin * 60000);
  return `${l.getUTCFullYear()}-${pad(l.getUTCMonth() + 1)}-${pad(l.getUTCDate())}`;
}

function formatLocal(v, offsetMin) {
  const d = asDate(v);
  if (!d) return '';
  const l = new Date(d.getTime() + offsetMin * 60000);
  return `${l.getUTCFullYear()}-${pad(l.getUTCMonth() + 1)}-${pad(l.getUTCDate())} ${pad(l.getUTCHours())}:${pad(l.getUTCMinutes())}`;
}

const hoursBetween = (a, b) => {
  const da = asDate(a);
  const db = asDate(b);
  return da && db ? (db - da) / 3600000 : null;
};

module.exports = { asDate, rangeFromQuery, formatLocal, hoursBetween, localDayStartUtc, ymdLocal };
