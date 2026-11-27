'use strict';
const { ApiError } = require('./errors');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Nombre de usuario: 3 a 30 caracteres; letras sin tilde, números, punto, guion y guion bajo. Se guarda en minúsculas.
const USERNAME_RE = /^[a-z0-9._-]{3,30}$/;
const USERNAME_HINT = 'Entre 3 y 30 caracteres: letras sin tilde, números, punto (.), guion (-) o guion bajo (_). Sin espacios.';

function normalizeUsername(v) {
  return typeof v === 'string' ? v.trim().toLowerCase() : '';
}

// Dice concretamente qué está mal (null si es válido). Recibe el valor ya normalizado.
function usernameProblem(s) {
  if (s.length < 3) return 'Debe tener al menos 3 caracteres.';
  if (s.length > 30) return 'No puede superar 30 caracteres.';
  if (/\s/.test(s)) return 'No puede tener espacios. Puedes usar un punto: juan.perez';
  if (!USERNAME_RE.test(s)) return 'Solo se permiten letras sin tilde ni ñ, números, punto (.), guion (-) y guion bajo (_).';
  return null;
}

class Validator {
  constructor(body) {
    this.src = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
    this.errors = {};
    this.out = {};
  }
  has(k) {
    const v = this.src[k];
    return v !== undefined && v !== null && !(typeof v === 'string' && v.trim() === '');
  }
  fail(k, msg) {
    if (!this.errors[k]) this.errors[k] = msg;
    return this;
  }
  string(k, { label = k, required = false, min = 0, max = 255, def } = {}) {
    if (!this.has(k)) {
      if (required) this.fail(k, `${label} es obligatorio.`);
      else if (def !== undefined) this.out[k] = def;
      return this;
    }
    const v = this.src[k];
    if (typeof v !== 'string') return this.fail(k, `${label} no es válido.`);
    const s = v.trim();
    if (s.length < min) return this.fail(k, `${label} debe tener al menos ${min} caracteres.`);
    if (s.length > max) return this.fail(k, `${label} no puede superar ${max} caracteres.`);
    this.out[k] = s;
    return this;
  }
  email(k, { label = 'Correo electrónico', required = false } = {}) {
    if (!this.has(k)) {
      if (required) this.fail(k, `${label} es obligatorio.`);
      return this;
    }
    const v = this.src[k];
    if (typeof v !== 'string') return this.fail(k, `${label} no es válido.`);
    const s = v.trim().toLowerCase();
    if (s.length > 160 || !EMAIL_RE.test(s)) return this.fail(k, `${label} no tiene un formato válido.`);
    this.out[k] = s;
    return this;
  }
  username(k, { label = 'El nombre de usuario', required = false } = {}) {
    if (!this.has(k)) {
      if (required) this.fail(k, `${label} es obligatorio.`);
      return this;
    }
    const v = this.src[k];
    if (typeof v !== 'string') return this.fail(k, `${label} no es válido.`);
    const s = normalizeUsername(v);
    const problem = usernameProblem(s);
    if (problem) return this.fail(k, problem);
    this.out[k] = s;
    return this;
  }
  int(k, { label = k, required = false, min = 1, max = 2147483647, def } = {}) {
    if (!this.has(k)) {
      if (required) this.fail(k, `${label} es obligatorio.`);
      else if (def !== undefined) this.out[k] = def;
      return this;
    }
    const raw = this.src[k];
    const n = typeof raw === 'number' ? raw : typeof raw === 'string' && /^-?\d+$/.test(raw.trim()) ? Number(raw) : NaN;
    if (!Number.isInteger(n) || n < min || n > max) return this.fail(k, `${label} no es válido.`);
    this.out[k] = n;
    return this;
  }
  enum(k, list, { label = k, required = false, def } = {}) {
    if (!this.has(k)) {
      if (required) this.fail(k, `${label} es obligatorio.`);
      else if (def !== undefined) this.out[k] = def;
      return this;
    }
    const v = this.src[k];
    if (typeof v !== 'string' || !list.includes(v)) return this.fail(k, `${label} no es una opción válida.`);
    this.out[k] = v;
    return this;
  }
  bool(k, { def } = {}) {
    const v = this.src[k];
    if (v === undefined || v === null || v === '') {
      if (def !== undefined) this.out[k] = def;
      return this;
    }
    if (v === true || v === 1 || v === '1' || v === 'true') this.out[k] = true;
    else if (v === false || v === 0 || v === '0' || v === 'false') this.out[k] = false;
    else this.fail(k, `${k} no es válido.`);
    return this;
  }
  date(k, { label = k, required = false } = {}) {
    if (!this.has(k)) {
      if (required) this.fail(k, `${label} es obligatorio.`);
      return this;
    }
    const v = this.src[k];
    if (typeof v !== 'string' || !isIsoDate(v.trim())) return this.fail(k, `${label} debe tener formato AAAA-MM-DD.`);
    this.out[k] = v.trim();
    return this;
  }
  password(k, { label = 'La contraseña', required = true } = {}) {
    if (!this.has(k)) {
      if (required) this.fail(k, `${label} es obligatoria.`);
      return this;
    }
    const v = this.src[k];
    const msg = passwordProblem(v, label);
    if (msg) return this.fail(k, msg);
    this.out[k] = v;
    return this;
  }
  mustAccept(k, msg) {
    const v = this.src[k];
    if (!(v === true || v === 'true' || v === 1 || v === '1')) this.fail(k, msg);
    return this;
  }
  done() {
    if (Object.keys(this.errors).length) throw new ApiError(400, 'Revisa los campos marcados.', this.errors);
    return this.out;
  }
}

function isIsoDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

// Política: 8 a 72 bytes (límite de bcrypt), con al menos una letra y un número.
function passwordProblem(v, label = 'La contraseña') {
  if (typeof v !== 'string') return `${label} no es válida.`;
  if (v.length < 8) return `${label} debe tener al menos 8 caracteres.`;
  if (Buffer.byteLength(v, 'utf8') > 72) return `${label} es demasiado larga (máximo 72 caracteres).`;
  if (!/[A-Za-zÁÉÍÓÚáéíóúÑñ]/.test(v) || !/\d/.test(v)) return `${label} debe incluir al menos una letra y un número.`;
  return null;
}

module.exports = { Validator, isIsoDate, passwordProblem, normalizeUsername, usernameProblem, USERNAME_RE, USERNAME_HINT };
