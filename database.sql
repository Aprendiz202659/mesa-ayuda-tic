-- =====================================================================
-- Mesa de Ayuda TIC  |  SGSST  |  Esquema v2.2 (MySQL 8 / MariaDB 10.5+)
-- Instalación NUEVA. Ejecuta todo el script en MySQL Workbench.
-- Es idempotente (CREATE TABLE IF NOT EXISTS), pero NO migra datos de la v1.
-- Los catálogos iniciales (categorías y prioridades) los crea la aplicación
-- la primera vez que arranca.
-- Si ya tenías la base de la v2.0/v2.1 (inicio con correo), NO hace falta borrarla:
-- al arrancar, la aplicación agrega la columna username y la llena sola.
-- =====================================================================
CREATE DATABASE IF NOT EXISTS mesa_ayuda_tic
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE mesa_ayuda_tic;

-- RF-001..003, RF-029: usuarios, roles y estado de la cuenta
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  username VARCHAR(30) NOT NULL UNIQUE,
  email VARCHAR(160) NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  department VARCHAR(120) NOT NULL DEFAULT '',
  phone VARCHAR(30) NOT NULL DEFAULT '',
  role ENUM('solicitante','tecnico','admin','lider') NOT NULL DEFAULT 'solicitante',
  active TINYINT(1) NOT NULL DEFAULT 1,
  privacy_accepted_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- RF-029: sesiones revocables (cerrar sesión / desactivar usuario)
CREATE TABLE IF NOT EXISTS sessions (
  jti CHAR(36) PRIMARY KEY,
  user_id INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  INDEX idx_sessions_user (user_id),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- RF-007, RF-024: categorías (parent_id NULL) y subcategorías (parent_id = categoría)
CREATE TABLE IF NOT EXISTS categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  parent_id INT NULL,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(255) NOT NULL DEFAULT '',
  active TINYINT(1) NOT NULL DEFAULT 1,
  UNIQUE KEY uq_category_name (parent_id, name),
  CONSTRAINT fk_category_parent FOREIGN KEY (parent_id) REFERENCES categories(id)
);

-- RF-008, RF-025: niveles de prioridad configurables (level 1 = más baja)
CREATE TABLE IF NOT EXISTS priorities (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(60) NOT NULL UNIQUE,
  level INT NOT NULL,
  description VARCHAR(255) NOT NULL DEFAULT '',
  active TINYINT(1) NOT NULL DEFAULT 1
);

-- RF-004, RF-005, RF-027: solicitudes
CREATE TABLE IF NOT EXISTS tickets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(50) NOT NULL UNIQUE,
  user_id INT NOT NULL,
  technician_id INT NULL,
  title VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  category_id INT NOT NULL,
  subcategory_id INT NOT NULL,
  impact ENUM('Bajo','Medio','Alto') NOT NULL DEFAULT 'Medio',
  urgency ENUM('Baja','Media','Alta') NOT NULL DEFAULT 'Media',
  priority_id INT NOT NULL,
  status ENUM('Nuevo','Asignado','En proceso','En espera del usuario','Resuelto','Cerrado','Reabierto') NOT NULL DEFAULT 'Nuevo',
  department VARCHAR(120) NOT NULL DEFAULT '',
  location VARCHAR(180) NOT NULL DEFAULT '',
  contact VARCHAR(160) NOT NULL DEFAULT '',
  solution TEXT NULL,
  reopen_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  assigned_at DATETIME NULL,
  resolved_at DATETIME NULL,
  closed_at DATETIME NULL,
  closed_by INT NULL,
  INDEX idx_tickets_status (status),
  INDEX idx_tickets_created (created_at),
  INDEX idx_tickets_user (user_id),
  INDEX idx_tickets_technician (technician_id),
  CONSTRAINT fk_ticket_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_ticket_technician FOREIGN KEY (technician_id) REFERENCES users(id),
  CONSTRAINT fk_ticket_closed_by FOREIGN KEY (closed_by) REFERENCES users(id),
  CONSTRAINT fk_ticket_category FOREIGN KEY (category_id) REFERENCES categories(id),
  CONSTRAINT fk_ticket_subcategory FOREIGN KEY (subcategory_id) REFERENCES categories(id),
  CONSTRAINT fk_ticket_priority FOREIGN KEY (priority_id) REFERENCES priorities(id)
);

-- RF-009, RF-011, RF-012, RF-013, RF-015, RF-019, RN-005:
-- una sola línea de tiempo con cambios de estado, asignaciones, comentarios, soluciones y reaperturas
CREATE TABLE IF NOT EXISTS ticket_events (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ticket_id INT NOT NULL,
  user_id INT NULL,
  type ENUM('creado','estado','asignacion','prioridad','solucion','comentario','reapertura','adjunto') NOT NULL,
  from_value VARCHAR(160) NULL,
  to_value VARCHAR(160) NULL,
  detail TEXT NULL,
  is_internal TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_events_ticket (ticket_id),
  CONSTRAINT fk_event_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id),
  CONSTRAINT fk_event_user FOREIGN KEY (user_id) REFERENCES users(id)
);

-- RF-006, RN-010: adjuntos (el archivo vive en la carpeta uploads/, aquí solo sus metadatos)
CREATE TABLE IF NOT EXISTS attachments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ticket_id INT NOT NULL,
  uploaded_by INT NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_name VARCHAR(80) NOT NULL,
  mime VARCHAR(100) NOT NULL,
  size INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_attachments_ticket (ticket_id),
  CONSTRAINT fk_attachment_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id),
  CONSTRAINT fk_attachment_user FOREIGN KEY (uploaded_by) REFERENCES users(id)
);

-- RF-016: notificaciones internas
CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  ticket_id INT NOT NULL,
  message VARCHAR(500) NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notifications_user (user_id, is_read),
  CONSTRAINT fk_notification_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_notification_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id)
);

-- RF-028, RNF-010: auditoría de acciones relevantes
CREATE TABLE IF NOT EXISTS audit_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  action VARCHAR(60) NOT NULL,
  entity VARCHAR(40) NOT NULL,
  entity_id INT NULL,
  detail TEXT NULL,
  ip VARCHAR(64) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_created (created_at),
  INDEX idx_audit_user (user_id),
  INDEX idx_audit_action (action)
);

-- Mantenimientos tecnológicos (módulo de la v1, se conserva)
CREATE TABLE IF NOT EXISTS maintenance (
  id INT AUTO_INCREMENT PRIMARY KEY,
  kind ENUM('Preventivo','Correctivo') NOT NULL,
  equipment VARCHAR(160) NOT NULL,
  inventory_code VARCHAR(100) NOT NULL DEFAULT '',
  department VARCHAR(120) NOT NULL DEFAULT '',
  responsible VARCHAR(120) NOT NULL DEFAULT '',
  technician_id INT NULL,
  scheduled_date DATE NULL,
  description TEXT NULL,
  diagnosis TEXT NULL,
  procedure_done TEXT NULL,
  result TEXT NULL,
  next_date DATE NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_maintenance_technician FOREIGN KEY (technician_id) REFERENCES users(id)
);
