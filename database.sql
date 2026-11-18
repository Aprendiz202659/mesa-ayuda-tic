CREATE DATABASE IF NOT EXISTS mesa_ayuda_tic
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE mesa_ayuda_tic;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  department VARCHAR(120) DEFAULT '',
  role ENUM('solicitante','tecnico','admin') NOT NULL DEFAULT 'solicitante',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tickets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) UNIQUE,
  user_id INT NOT NULL,
  technician_id INT NULL,
  department VARCHAR(120) DEFAULT '',
  location VARCHAR(180) DEFAULT '',
  category VARCHAR(100) NOT NULL,
  subcategory VARCHAR(120) NOT NULL,
  description TEXT NOT NULL,
  priority ENUM('Baja','Media','Alta','Crítica') DEFAULT 'Media',
  status ENUM('Nuevo','Asignado','En proceso','En espera del usuario','Resuelto','Cerrado') DEFAULT 'Nuevo',
  solution TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  resolved_at DATETIME NULL,
  CONSTRAINT fk_ticket_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_ticket_technician FOREIGN KEY (technician_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  ticket_id INT NOT NULL,
  message VARCHAR(500) NOT NULL,
  is_read TINYINT(1) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notification_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_notification_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id)
);

CREATE TABLE IF NOT EXISTS maintenance (
  id INT AUTO_INCREMENT PRIMARY KEY,
  kind ENUM('Preventivo','Correctivo') NOT NULL,
  equipment VARCHAR(160) NOT NULL,
  inventory_code VARCHAR(100) DEFAULT '',
  department VARCHAR(120) DEFAULT '',
  responsible VARCHAR(120) DEFAULT '',
  technician_id INT NULL,
  scheduled_date DATE NULL,
  description TEXT,
  diagnosis TEXT,
  procedure_done TEXT,
  result TEXT,
  next_date DATE NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_maintenance_technician FOREIGN KEY (technician_id) REFERENCES users(id)
);
