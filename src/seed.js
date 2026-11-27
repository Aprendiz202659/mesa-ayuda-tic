'use strict';
// Catálogos iniciales (se crean solo si las tablas están vacías). Después los administra el admin (RF-024/025).
const DEFAULT_PRIORITIES = [
  { name: 'Baja', level: 1, description: 'Sin afectación del trabajo; puede esperar.' },
  { name: 'Media', level: 2, description: 'Afecta parcialmente el trabajo.' },
  { name: 'Alta', level: 3, description: 'Afecta el trabajo de una persona o área.' },
  { name: 'Crítica', level: 4, description: 'Servicio detenido o riesgo de seguridad.' }
];

const DEFAULT_CATEGORIES = {
  'Redes y conectividad': ['Internet', 'Red Wi-Fi', 'Red cableada (Ethernet)', 'Red institucional', 'VPN', 'Conexión lenta o intermitente'],
  'Hardware y equipos': ['Computador no enciende', 'Teclado o mouse', 'Monitor', 'Impresora o escáner', 'Daño físico', 'Componentes o préstamo de equipo'],
  'Software y aplicaciones': ['Instalación de software', 'Actualización de programas', 'Error en aplicación', 'Sistema operativo', 'Sistema institucional', 'Licencias'],
  'Cuentas y accesos': ['Restablecer contraseña', 'Cuenta bloqueada', 'Crear usuario', 'Permisos de acceso', 'Inicio de sesión', 'Acceso a plataforma'],
  'Correo y comunicaciones': ['Enviar o recibir correos', 'Configurar correo', 'Correo bloqueado', 'Videoconferencia', 'Herramienta de comunicación'],
  'Seguridad informática': ['Correo sospechoso / phishing', 'Posible virus', 'Alerta de seguridad', 'Acceso no autorizado', 'Pérdida o exposición de información', 'Antivirus'],
  'Mantenimiento tecnológico': ['Mantenimiento preventivo', 'Mantenimiento correctivo', 'Limpieza y revisión', 'Actualización de sistemas', 'Mantenimiento de impresora', 'Mantenimiento de red', 'Revisión de servidores'],
  'Solicitudes de servicios TIC': ['Instalar equipo', 'Punto de red', 'Configurar dispositivo', 'Traslado de equipo', 'Nuevo recurso tecnológico', 'Asesoría técnica']
};

async function seedDefaults(db) {
  const [[p]] = await db.query('SELECT COUNT(*) AS n FROM priorities');
  if (!p.n) {
    for (const x of DEFAULT_PRIORITIES) {
      await db.query('INSERT INTO priorities (name,level,description) VALUES (?,?,?)', [x.name, x.level, x.description]);
    }
  }
  const [[c]] = await db.query('SELECT COUNT(*) AS n FROM categories');
  if (!c.n) {
    for (const [name, subs] of Object.entries(DEFAULT_CATEGORIES)) {
      const [r] = await db.query('INSERT INTO categories (parent_id,name) VALUES (NULL,?)', [name]);
      for (const s of subs) await db.query('INSERT INTO categories (parent_id,name) VALUES (?,?)', [r.insertId, s]);
    }
  }
}

module.exports = { seedDefaults, DEFAULT_PRIORITIES, DEFAULT_CATEGORIES };
