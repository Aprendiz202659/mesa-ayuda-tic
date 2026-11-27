'use strict';
const path = require('path');

const bool = (v, d) =>
  v === undefined || v === '' ? d : ['1', 'true', 'yes', 'si', 'sí'].includes(String(v).toLowerCase());
const int = (v, d) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : d;
};

function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || 'development';
  const jwtSecret = env.JWT_SECRET || '';
  if (nodeEnv !== 'test' && jwtSecret.length < 32) {
    throw new Error(
      'JWT_SECRET no está definido o tiene menos de 32 caracteres.\n' +
        'Genera uno con: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"\n' +
        'y pégalo en tu archivo .env'
    );
  }
  return {
    nodeEnv,
    port: int(env.PORT, 3000),
    jwtSecret,
    sessionHours: int(env.SESSION_HOURS, 12),
    allowSelfRegister: bool(env.ALLOW_SELF_REGISTER, true),
    trustProxy: bool(env.TRUST_PROXY, false),
    tzOffsetMinutes: int(env.TZ_OFFSET_MINUTES, -300),
    uploadDir: path.resolve(env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads')),
    maxUploadMb: int(env.MAX_UPLOAD_MB, 5),
    maxAttachmentsPerTicket: int(env.MAX_ATTACHMENTS, 5),
    supportPhone: (env.SUPPORT_PHONE || '').trim(),
    supportEmail: (env.SUPPORT_EMAIL || '').trim(),
    db: {
      host: env.DB_HOST || 'localhost',
      port: int(env.DB_PORT, 3306),
      user: env.DB_USER || 'root',
      password: env.DB_PASSWORD || '',
      database: env.DB_NAME || 'mesa_ayuda_tic'
    }
  };
}

module.exports = { loadConfig };
