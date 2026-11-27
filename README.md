# Mesa de Ayuda TIC · SGSST (v2.2)

Sistema de Gestión de Solicitudes de Soporte Técnico de **SEGURIDAD NACIONAL LTDA.**
Aplicación web (Node.js + Express + MySQL) que sigue el *Documento de Requerimientos Técnicos* del proyecto.
La trazabilidad requisito por requisito está en [`CAMBIOS.md`](CAMBIOS.md).

## Requisitos
- **Node.js 18 o superior** (para ejecutar las pruebas automáticas se necesita Node 22.5+).
- **MySQL 8** (o MariaDB 10.5+) y MySQL Workbench.

## Instalación (Windows / PowerShell)

1. **Instalar dependencias**
   ```powershell
   npm install
   ```
2. **Crear la base de datos.** Abre `database.sql` en MySQL Workbench y ejecútalo completo (⚡).
   Crea la base `mesa_ayuda_tic` y todas las tablas. Las categorías y prioridades iniciales las crea la
   aplicación sola la primera vez que arranca.
3. **Configurar el entorno**
   ```powershell
   copy .env.example .env
   ```
   Edita `.env` y completa **`DB_PASSWORD`** y **`JWT_SECRET`**. Para generar un `JWT_SECRET` seguro:
   ```powershell
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```
   La aplicación **no arranca** si `JWT_SECRET` falta o tiene menos de 32 caracteres (a propósito).
4. **Crear el primer administrador** (te pedirá la contraseña sin mostrarla). Los datos son: nombre, **nombre de usuario** (con el que inicia sesión) y área:
   ```powershell
   npm run create-admin -- "Nombre Apellido" usuario.admin "TIC"
   ```
5. **Iniciar**
   ```powershell
   npm start        # producción
   npm run dev      # desarrollo (se reinicia al guardar cambios)
   ```
   Abre <http://localhost:3000>.

## Cuentas e inicio de sesión
- Se inicia sesión con **nombre de usuario y contraseña** (no con correo). El usuario no distingue mayúsculas: `Juan.Perez` y `juan.perez` son el mismo.
- **Crear cuenta desde el login:** pestaña *Crear cuenta* (o el enlace *Créala aquí*). Pide **nombre completo, área, nombre de usuario y contraseña** (con confirmación) y la autorización de datos personales. Al terminar, entra directamente.
  Las cuentas creadas así son siempre de **solicitante**; para hacer a alguien técnico, líder o administrador, el administrador le cambia el rol en *Usuarios*.
- **Nombre de usuario:** 3 a 30 caracteres; letras sin tilde ni ñ, números, punto, guion y guion bajo; sin espacios (ej.: `juan.perez`).
- **Contraseña:** mínimo 8 caracteres, con al menos una letra y un número.
- El administrador también crea cuentas en *Usuarios*; ahí el correo y el teléfono son opcionales.
- Para que **solo** el administrador cree cuentas, pon `ALLOW_SELF_REGISTER=false` en `.env`.

### Si ya tenías la base creada con la versión anterior (inicio con correo)
No borres nada. Al arrancar (`npm start`), la aplicación agrega sola la columna de nombre de usuario y le asigna a cada
usuario existente la parte de su correo antes de la `@` (ej.: `juan.perez@empresa.com` → `juan.perez`; si se repite, le añade un número).
**La lista queda impresa en la consola**: guárdala y avísale a cada persona su usuario. Las contraseñas no cambian.
Este paso necesita que el usuario de MySQL tenga permiso `ALTER` (con `root` funciona); solo ocurre una vez.

> **Importante:** no subas `.env` a GitHub ni lo incluyas al comprimir el proyecto. Tampoco `node_modules`
> ni la carpeta `uploads/` (ya están en `.gitignore`).

## Roles y permisos

| Capacidad | Solicitante | Técnico | Líder de TIC | Administrador |
|---|:-:|:-:|:-:|:-:|
| Crear solicitudes y adjuntar archivos | ✔ | ✔ | ✔ | ✔ |
| Ver solicitudes | solo las suyas | asignadas a él, cola sin asignar y las que él creó | todas | todas |
| Comentar | ✔ (públicos) | ✔ (públicos e internos) | ✔ | ✔ |
| Cambiar estado, prioridad y registrar solución | – | ✔ (sus casos y la cola) | – | ✔ |
| Asignar o reasignar técnico | – | solo tomar casos libres | ✔ | ✔ |
| Reabrir una solicitud resuelta o cerrada | ✔ (las suyas) | ✔ (las que tiene asignadas o creó) | ✔ | ✔ |
| Tablero de indicadores | propio | de su alcance | ✔ | ✔ |
| Reportes y exportación CSV | – | – | ✔ | ✔ |
| Usuarios, categorías, prioridades, auditoría | – | – | – | ✔ |

El rol se consulta en la base de datos **en cada petición**: si cambias el rol o desactivas a alguien, el cambio aplica al instante.

## Flujo de una solicitud
`Nuevo` → `Asignado` → `En proceso` ⇄ `En espera del usuario` → `Resuelto` → `Cerrado` (y `Reabierto` desde Resuelto/Cerrado).
- **Resolver o cerrar exige la solución documentada.**
- **Cerrar pide confirmación** y deja el caso de solo lectura hasta que alguien lo reabra con un motivo.
- La **prioridad se sugiere** automáticamente según impacto y urgencia; el técnico puede ajustarla.
- Cada cambio queda en el **historial** (quién, cuándo, de qué a qué) y en la **auditoría**.

## Variables de entorno (`.env`)

| Variable | Por defecto | Descripción |
|---|---|---|
| `JWT_SECRET` | – (obligatoria) | Clave de firma de sesiones, mínimo 32 caracteres |
| `SESSION_HOURS` | 12 | Duración de una sesión |
| `PORT` | 3000 | Puerto HTTP |
| `DB_HOST` `DB_PORT` `DB_USER` `DB_PASSWORD` `DB_NAME` | localhost / 3306 / root / – / mesa_ayuda_tic | Conexión a MySQL |
| `ALLOW_SELF_REGISTER` | true | `true` = se puede crear cuenta desde el login (como solicitante). `false` = solo el administrador crea cuentas |
| `TZ_OFFSET_MINUTES` | -300 | Zona horaria para cortes de fecha en reportes (Colombia = UTC-5) |
| `UPLOAD_DIR` `MAX_UPLOAD_MB` `MAX_ATTACHMENTS` | ./uploads / 5 / 5 | Adjuntos |
| `SUPPORT_PHONE` `SUPPORT_EMAIL` | vacío | Contacto que se muestra en la tarjeta “¿Necesitas ayuda?” del panel del usuario. Vacío = no se muestra |
| `TRUST_PROXY` | false | `true` solo si hay un proxy inverso con HTTPS delante |

## Vista previa del diseño sin MySQL
Para ver la aplicación con datos de ejemplo sin instalar MySQL (usa una base en memoria; requiere Node 22.5+):
```powershell
$env:DEMO="1"; $env:SUPPORT_PHONE="Ext. 1234"; $env:SUPPORT_EMAIL="soporte@empresa.com"
node testing/e2e-server.js
```
Abre <http://127.0.0.1:4100> e ingresa con los usuarios `juan` (solicitante, solo con `DEMO=1`), `tecnico`, `lider` o `admin`; la contraseña de todos es `Clave1234`. **Solo para desarrollo:** los datos se pierden al cerrar y las credenciales son públicas.

## Pruebas
```powershell
npm test
```
Ejecuta las pruebas unitarias y de API (la API real contra una base SQLite en memoria; el esquema se deriva
de `database.sql`). Requiere Node 22.5+; con una versión menor se omiten las de API.
**Estas pruebas no sustituyen una prueba contra MySQL real**: valida la lógica, no la sintaxis propia de MySQL.

## Puesta en marcha en la empresa (Windows + XAMPP)

**1. Elige el computador servidor.** Uno que permanezca encendido en horario laboral, conectado por **cable** a la red.
Pide a quien administra la red que le deje la **IP fija** (reserva DHCP): si la IP cambia, los usuarios dejan de entrar.

**2. Deja el proyecto en `C:\MESA_AYUDA`** con la base creada y el administrador creado (ver *Instalación*).

**3. Doble clic en `instalacion-windows\INSTALAR.bat`** (acepta el permiso de administrador). El instalador:
- instala MySQL de XAMPP como servicio de Windows (arranca solo al encender el equipo);
- crea la tarea programada **Mesa de Ayuda TIC**, que arranca el servidor al encender el equipo, sin iniciar sesión, y lo reinicia si se detiene;
- abre el puerto en el Firewall de Windows (solo redes de dominio/privadas);
- programa la **copia de seguridad diaria** (base de datos + adjuntos en `C:\Respaldos\MesaAyudaTIC`, 30 días) y hace la primera;
- evita que el equipo se suspenda con el cargador conectado;
- muestra la dirección que deben abrir los usuarios (ej.: `http://192.168.1.50:3000`) y crea el acceso directo `instalacion-windows\Mesa de Ayuda TIC.url` para repartir.

Se puede ejecutar de nuevo cuantas veces quieras (por ejemplo, para reiniciar el servidor después de actualizar archivos).
`DESINSTALAR.bat` quita el arranque automático, el respaldo programado y la regla del firewall; no borra datos.

**4. Prueba desde otro computador** de la red: abre la dirección, crea una cuenta de prueba y reporta un problema.

**5. Crea las cuentas del equipo TIC** (técnicos y líder) en *Usuarios*. Los empleados crean su propia cuenta desde el login.

**6. Anuncia la herramienta** a los empleados con la dirección (o el acceso directo) y cómo crear la cuenta.

### Operación diaria
| Tarea | Cómo |
|---|---|
| Ver si el servidor está funcionando | Abre la dirección; o en el servidor: `logs\servidor.log` |
| Reiniciar el servidor | Ejecuta `INSTALAR.bat` otra vez, o reinicia el equipo |
| Copia de seguridad manual | `npm run respaldo` |
| Comprobar base de datos y administrador | `npm run verificar` |
| Restaurar una copia | Detén el servidor (`DESINSTALAR.bat`), ejecuta `cmd /c "C:\xampp\mysql\bin\mysql.exe -u root mesa_ayuda_tic < C:\Respaldos\MesaAyudaTIC\<fecha>\mesa_ayuda_tic.sql"`, copia la carpeta `uploads` de esa copia sobre `C:\MESA_AYUDA\uploads` y vuelve a ejecutar `INSTALAR.bat` |

Variables opcionales del `.env` para los respaldos: `BACKUP_DIR` (carpeta), `BACKUP_DAYS` (días que se guardan, 30 por defecto) y `MYSQLDUMP_PATH` (si mysqldump no está en `C:\xampp\mysql\bin`).

**Copia también `C:\Respaldos\MesaAyudaTIC` fuera del servidor** (USB, disco de red o nube) al menos cada semana, y prueba
restaurar una copia una vez: si el disco del servidor se daña, las copias que están en el mismo disco se pierden con él.

## Despliegue y seguridad (antes de usarlo con datos reales)

- **HTTPS.** El documento exige no transmitir credenciales en texto plano. Publica la aplicación detrás de un
  proxy inverso con certificado (IIS/ARR, Nginx, Caddy) y pon `TRUST_PROXY=true`. Sin HTTPS, las contraseñas
  viajan sin cifrar por la red.
- **Usuario de base de datos con mínimos privilegios** (no uses `root` en producción). En Workbench:
  ```sql
  CREATE USER 'mesa_app'@'localhost' IDENTIFIED BY 'una-clave-larga-y-unica';
  GRANT SELECT, INSERT, UPDATE, DELETE ON mesa_ayuda_tic.* TO 'mesa_app'@'localhost';
  ```
  y usa ese usuario en `DB_USER`/`DB_PASSWORD`. Las tablas se crean ejecutando `database.sql` desde Workbench con tu usuario administrador de MySQL; la aplicación y `create-admin` funcionan con el usuario limitado.
- **Copias de seguridad (RNF-009).** Hay que respaldar **dos cosas**: la base de datos y la carpeta `uploads/`.
  ```powershell
  mysqldump -u mesa_app -p --single-transaction mesa_ayuda_tic > respaldo_2026-11-20.sql
  ```
  Define frecuencia, responsable y lugar de almacenamiento, y **prueba la restauración** al menos una vez
  (`mysql -u root -p mesa_ayuda_tic < respaldo.sql`). Un respaldo que nunca se restauró no es un respaldo.
- **Un solo proceso.** El límite de intentos de inicio de sesión (5 fallos por usuario en 15 min) y de registro (20 cuentas por hora desde una misma IP) vive en memoria; si ejecutas varias instancias, cada una lleva su propia cuenta.

## Venir de la versión 1
El esquema cambió (categorías en tablas, ids de prioridad, historial, sesiones…). **`database.sql` no migra datos de la v1.**
Si solo tienes datos de prueba, crea la base nueva. Si tienes solicitudes reales que conservar, haz primero
un respaldo (`mysqldump`) y pide una migración a medida: no se incluye porque no se pudo probar contra tus datos reales.

## Estructura
```
server.js              Arranque (carga .env, conecta MySQL, actualiza el esquema si hace falta, siembra catálogos)
src/migrate.js         Actualización automática de bases v2.0/v2.1 (agrega el nombre de usuario)
src/app.js             Construye la aplicación Express
src/config.js          Lectura y validación de variables de entorno
src/routes/            auth, users, catalog, tickets, attachments, notifications, reports, audit, maintenance
src/middleware/        auth (sesión + rol), seguridad (CSP), límite de intentos, errores
src/lib/               validación, permisos, eventos/notificaciones, auditoría, fechas, CSV, prioridad
public/                Interfaz (HTML + CSS + módulos JS sin paso de compilación)
public/js/views/       Una vista por pantalla (dashboardUser.js = panel del solicitante)
scripts/create-admin.js
test/                  Pruebas unitarias y de API
testing/               Ayudantes de prueba (SQLite en memoria y servidor para navegador). Solo desarrollo.
```
