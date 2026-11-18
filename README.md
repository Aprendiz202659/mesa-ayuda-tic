# Mesa de Ayuda TIC

Aplicación web inicial funcional con Node.js, Express, MySQL, HTML, CSS y JavaScript.

## Requisitos
- Node.js LTS instalado.
- MySQL Server instalado y en ejecución (puedes usar MySQL Workbench).
- Visual Studio Code.

## 1. Crear la base de datos
1. Abre MySQL Workbench y conéctate a tu servidor local.
2. Abre el archivo `database.sql`.
3. Ejecuta todo el script (icono del rayo). Esto crea la base `mesa_ayuda_tic` y sus tablas.

## 2. Configurar el proyecto
1. Abre la carpeta `mesa_ayuda_tic` en Visual Studio Code.
2. En la terminal integrada ejecuta:

```bash
npm install
```

3. Copia `.env.example` y pega una copia llamada `.env`.
4. Abre `.env` y configura `DB_USER`, `DB_PASSWORD` y `JWT_SECRET` según tu instalación de MySQL.

## 3. Crear usuarios TIC
Primero crea una cuenta normal desde la pantalla de registro de la aplicación. Para convertirla en técnico o administrador, ejecuta en MySQL Workbench (reemplaza el correo):

```sql
USE mesa_ayuda_tic;
UPDATE users SET role = 'tecnico' WHERE email = 'tecnico@empresa.com';
-- Para administrador:
UPDATE users SET role = 'admin' WHERE email = 'admin@empresa.com';
```

Los registros públicos siempre crean solicitantes; esto evita que cualquiera se registre como técnico o administrador.

## 4. Ejecutar
En la terminal de VS Code:

```bash
npm start
```

Abre en el navegador: http://localhost:3000

Para detener el servidor: `Ctrl + C`.

## Funcionalidades incluidas
- Registro e inicio de sesión.
- Roles solicitante, técnico y administrador.
- Formulario dinámico por categoría y subcategoría.
- Creación de tickets con código TIC-000001.
- Panel TIC con estadísticas y listado.
- Asignación de técnico y actualización de estados.
- Solución obligatoria para resolver o cerrar tickets.
- Notificaciones dentro de la plataforma.
- Historial de tickets del solicitante.
- Registro e historial básico de mantenimientos.

## Notas importantes
- Las notificaciones son internas dentro de la plataforma. El envío por correo electrónico no está configurado.
- La actualización de tickets se consulta al volver a cargar la vista; no usa WebSockets.
- Este es un punto de partida funcional para desarrollo y pruebas locales, no una versión lista para producción. Antes de desplegarlo, configura HTTPS, secretos robustos, copias de seguridad, validaciones adicionales, políticas de privacidad y controles de seguridad.
