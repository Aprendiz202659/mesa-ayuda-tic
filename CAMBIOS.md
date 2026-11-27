# Cambios v1 → v2.2 y trazabilidad con el Documento de Requerimientos

## Instalación para producción en Windows (v2.2)
- `instalacion-windows/INSTALAR.bat`: deja el servidor funcionando solo (tarea programada al encender el equipo con reinicio automático, MySQL de XAMPP como servicio, puerto abierto en el firewall, respaldo diario, sin suspensión) y crea el acceso directo para los usuarios. `DESINSTALAR.bat` lo revierte sin borrar datos.
- `npm run respaldo` (`scripts/respaldo.js`): base de datos + adjuntos, con verificación del archivo y limpieza de copias de más de 30 días. Probado con restauración real en MariaDB. Una copia que falla nunca borra otra buena del mismo minuto.
- `npm run verificar`: comprueba la conexión a MySQL y que exista un administrador.
- Los scripts de Windows (`.ps1`/`.bat`) no se pudieron ejecutar en este entorno (Linux); se revisaron a mano para PowerShell 5.1.

## Portal sencillo del solicitante (v2.2)
El usuario que no es del equipo TIC ve una aplicación aparte, mínima (`public/js/views/portal.js`): sin menú lateral, indicadores ni términos técnicos.
- **Inicio:** saludo, botón grande *Reportar un problema*, aviso cuando el técnico espera su respuesta y la lista de sus solicitudes con el estado en palabras sencillas (Recibida, Asignada a un técnico, En atención, Esperando tu respuesta, Solucionada, Cerrada).
- **Reportar un problema:** 4 preguntas: con qué necesita ayuda (botones con ícono), qué pasa exactamente, la descripción y si puede seguir trabajando (reemplaza impacto + urgencia). Ubicación y foto son opcionales. El título se toma de la primera frase de la descripción.
- **Ver mi solicitud:** barra de avance de 4 pasos, mensaje claro del estado, conversación tipo chat con el técnico, adjuntos y botón para reabrir si el problema sigue.
- El técnico, el líder y el administrador siguen viendo la aplicación completa, sin cambios.

## Novedades de la v2.2: inicio de sesión con nombre de usuario y registro desde el login

- **Inicio de sesión con nombre de usuario** (antes era con correo). No distingue mayúsculas.
- **Crear cuenta desde el login** con: nombre completo, área (obligatoria), nombre de usuario y contraseña con confirmación, más la autorización de datos personales (Ley 1581). Crea siempre un *solicitante* y entra directamente.
- **Correo opcional.** En *Usuarios* el administrador ve y edita el nombre de usuario; el correo y el teléfono pasan a ser opcionales.
- **Bases existentes:** al arrancar, `src/migrate.js` agrega la columna `username` y la llena a partir del correo (lista impresa en la consola). Probado contra MariaDB 10.11 real, incluido que una segunda ejecución no hace nada.
- `create-admin` ahora recibe `"Nombre" usuario "Área"`.

**Defectos corregidos en esta revisión:**
| Problema | Corrección |
|---|---|
| El `JWT_SECRET` del `.env` tenía 12 caracteres: **la aplicación no arrancaba** | Se generó uno de 96 caracteres. Se agregó `.env.example` (el README lo mencionaba pero no existía) |
| Los formularios de login y registro repetían los `id` de los campos: al tocar la etiqueta "Contraseña" en *Crear cuenta* se enfocaba el campo del login | Cada formulario usa sus propios `id` |
| El límite de registros contaba también los intentos con errores: equivocarse 10 veces en el formulario (o 10 personas de una oficina detrás de la misma IP) bloqueaba el registro una hora | Solo cuentan los registros exitosos; tope de 20 por hora por IP |
| `public/app.js` era código de la v1 que ya no se cargaba | Eliminado |
| Las ayudas de los campos no estaban asociadas al campo para lectores de pantalla | `aria-describedby` en cada campo con ayuda |
| Faltaba el ícono de la pestaña del navegador (404 en cada carga) | Se usa el emblema de la empresa |

**Verificado en esta versión:** 82 pruebas automáticas; recorrido completo contra **MariaDB 10.11 real** (`database.sql`, `create-admin`, registro, inicio de sesión, alta de usuarios por el admin, duplicados de usuario y de correo, creación y búsqueda de solicitudes); recorrido en Chrome real del registro desde el login (errores por campo, contraseñas que no coinciden, entrada automática), cierre e inicio de sesión con mayúsculas, perfil y la pantalla de *Usuarios*; vista móvil a 390 px sin desborde. **Sigue sin probarse en MySQL 8 de Windows** (MariaDB es muy compatible, pero no idéntico).


## 0. Novedades de la v2.1: rediseño del panel del usuario

Se rehízo el **panel del solicitante** a partir del mockup entregado, y con él el marco común de la aplicación
(barra lateral oscura, barra superior con búsqueda, campana y menú de usuario). **No hay cambios en la base de datos**:
basta con reemplazar los archivos.

**Qué incluye:** banner de bienvenida con acceso a “Nueva solicitud”; 4 indicadores (mis solicitudes, en proceso, resueltas, tiempo promedio con tendencia);
tabla de solicitudes recientes; “Estado de mi última solicitud” con anillo de avance (paso X de 5); tarjeta de ayuda;
aviso cuando hay solicitudes esperando respuesta del usuario; páginas **Mi perfil** y **Ayuda**; indicador de conexión real; versión del sistema.

**Dónde me aparté del mockup (y por qué):**

| Mockup | Lo que hice |
|---|---|
| “¡Bienvenido, Juan!” | “¡Hola, Juan!”: evita el género gramatical con usuarios y usuarias |
| “Mis reportes” | No incluido: el documento reserva los reportes al líder y al administrador (RN-011) |
| Ext. 1234 y correo de soporte | Son **configurables** (`SUPPORT_PHONE`, `SUPPORT_EMAIL`); si están vacíos no se muestran. No inventé datos de contacto |
| Códigos `#SG-1048` | Se conserva el formato `TIC-000001` del sistema |
| Estados “En atención / Asignada / Cerrada” | Se conservan los nombres del flujo del documento. Cada estado lleva símbolo + texto, no solo color (requisito de accesibilidad) |
| “Tiempo promedio 2.5 días, -20 % vs. mes anterior” | Promedio de **sus** solicitudes resueltas; la tendencia compara los últimos 30 días con los 30 previos (se rotula así, no “mes anterior”). Si no hay datos suficientes, lo dice |
| Ilustración de la agente | Ícono vectorial propio (no hay recurso gráfico ni licencia para ese dibujo) |
| “Mi perfil” y “Ayuda” | Páginas sencillas: el perfil es de solo lectura (editar datos lo hace el administrador); la ayuda explica el flujo y los estados |

**El marco nuevo lo usan todos los roles**: técnico, líder y administrador ven la nueva barra lateral, pero su contenido
(listados, detalle, reportes, administración) **todavía no se ha rediseñado**; eso viene en las siguientes etapas.

**Defectos encontrados y corregidos durante este trabajo:** la página se desbordaba a 768 px y a 1181 px (la causa en 1181 era sutil:
textos solo-para-lectores-de-pantalla dentro de tablas con scroll “escapaban” del contenedor; se corrigió para todas las tablas);
en laptops de 1280 px la tabla tenía que desplazarse por dentro. Se midieron 15 anchos de pantalla entre 320 y 1672 px sin desbordes.


Este documento dice **qué se hizo, dónde está y qué falta**. Los códigos (RF, RN, RNF) son los del
*Documento de Requerimientos Técnicos*.

## 1. Correcciones de la revisión anterior (ya integradas)

| Problema detectado en v1 | Qué se hizo |
|---|---|
| Una petición con datos inesperados **tumbaba el servidor** (verificado) | Todos los handlers pasan por `wrap()` + manejador global de errores; validación de tipos en cada entrada |
| `JWT_SECRET` de 12 caracteres y clave por defecto en el código | La app no arranca sin un secreto de 32+ caracteres; se eliminó el valor por defecto |
| Sin límite de intentos de login | 5 fallos por usuario/IP y 30 por IP en 15 min → `429` con `Retry-After`; también límite en registro |
| Mensaje de notificación de 500 caracteres rompía la actualización a medias | Mensajes truncados + cambios en transacción (todo o nada) |
| `resolved_at` se sobrescribía y no se limpiaba al reabrir | Se conserva la fecha original y se limpia al reabrir |
| Fechas `DATE` con desfase de un día | `dateStrings` para DATE; todo `TIMESTAMP` en UTC y la interfaz lo muestra en hora local |
| `/api/health` filtraba `e.message` de MySQL | Respuesta genérica `503`; el detalle solo va al log |
| `console.log` de depuración, CORS abierto, body de 5 MB | Eliminados / reducido a 100 KB (8 MB solo en adjuntos) |
| Rol guardado en el token 12 h | El rol y el estado de la cuenta se leen de la BD en cada petición |
| `GET /api/tickets` devolvía todo; sin paginación | Paginado (máx. 100) con filtros y búsqueda en el servidor |
| Rutas `/api/*` desconocidas devolvían HTML | `404` en JSON |
| Pantalla en blanco si caducaba la sesión | La interfaz muestra aviso y vuelve al inicio de sesión; las vistas tienen "Reintentar" |

## 2. Matriz de trazabilidad

Estado: ✅ cumplido · 🟡 cumplido parcialmente · ❌ no incluido

### Requerimientos funcionales

| ID | Estado | Dónde / cómo |
|---|:-:|---|
| RF-001 Inicio de sesión | ✅ | `routes/auth.js`. Con nombre de usuario y contraseña. Mensaje genérico ante error; cuenta desactivada se informa solo con contraseña correcta |
| RF-002 Control de roles | ✅ | 4 roles (`solicitante`, `tecnico`, `admin`, `lider`); `lib/perms.js`, menú por rol, rutas protegidas en servidor **y** en interfaz |
| RF-003 Administrar usuarios | ✅ | `routes/users.js`, pantalla *Usuarios*. Crear, editar, restablecer clave, desactivar (cierra sus sesiones). No se puede quitar el último admin ni auto-degradarse |
| RF-004 Crear solicitud | ✅ | `POST /api/tickets`, número único `TIC-000001` |
| RF-005 Datos de solicitud | ✅ | Título, descripción, categoría, tipo, ubicación, área, contacto y solicitante |
| RF-006 Adjuntar evidencia | ✅ | pdf, png, jpg, docx, xlsx, txt, log, csv; máx. 5 MB y 5 por ticket (configurable). Se valida extensión **y** contenido; nombre aleatorio en disco; descarga solo con permiso |
| RF-007 Categorizar | ✅ | Categoría + tipo de requerimiento, desde tablas administrables |
| RF-008 Prioridad por impacto/urgencia | ✅ | Matriz 3×3 sugiere la prioridad; el técnico la ajusta. Se elige siempre entre las configuradas (RN-008) |
| RF-009 Asignar técnico | 🟡 | Asignar/reasignar a un **técnico** con responsable y fecha (historial). **No hay "grupos de soporte"** |
| RF-010 Consultar solicitudes | ✅ | Listado paginado según rol |
| RF-011 Actualizar estado | ✅ | Guarda estado, fecha y usuario (RN-005) |
| RF-012 Comentarios | ✅ | Comentarios públicos y notas internas (ocultas al solicitante) |
| RF-013 Registrar solución | ✅ | Campo de solución en el historial |
| RF-014 Cerrar solicitud | ✅ | Exige solución (RN-006), pide confirmación, registra fecha y responsable |
| RF-015 Reabrir | ✅ | Motivo obligatorio (mín. 10 caracteres), queda en historial; contador de reaperturas |
| RF-016 Notificar cambios | 🟡 | Notificaciones **dentro de la aplicación** (creación, asignación, estado, comentario, reapertura) con contador. **No envía correo** (el documento lo condiciona a configurar un servicio) |
| RF-017 Buscar | ✅ | Por código o palabras (título/descripción) |
| RF-018 Filtrar | ✅ | Estado, fecha, categoría, prioridad, técnico y solicitante, combinables; enlaces compartibles |
| RF-019 Historial | ✅ | Línea de tiempo con cambios de estado, asignaciones, prioridad, solución, comentarios, adjuntos y reaperturas |
| RF-020 Reporte por estado | ✅ | `GET /api/reports/summary` |
| RF-021 Reporte por categoría | ✅ | Por categoría, prioridad, causas frecuentes y carga por técnico |
| RF-022 Reporte de tiempos | ✅ | Media, mediana y máximo: creación→asignación y creación→resolución/cierre |
| RF-023 Exportar | 🟡 | **CSV** (4 reportes) para Excel (`;` y UTF-8 con BOM; fórmulas neutralizadas). No hay PDF |
| RF-024 Administrar categorías | ✅ | Crear, editar, desactivar (no se borran: las solicitudes existentes las referencian) |
| RF-025 Administrar prioridades | ✅ | Igual; siempre queda al menos una activa. Los cambios aplican a solicitudes nuevas |
| RF-026 Validar campos | ✅ | Validación en servidor con mensaje por campo, mostrado junto al campo |
| RF-027 Identificador único | ✅ | Restricción `UNIQUE` + generación dentro de una transacción |
| RF-028 Auditoría | ✅ | Tabla `audit_log` + pantalla para el admin. No guarda contraseñas (hay prueba) |
| RF-029 Gestionar sesión | ✅ | El cierre elimina la sesión **en el servidor**: el token queda inválido aunque alguien lo hubiera copiado |
| RF-030 Tablero | ✅ | Inicio por rol y reportes para el líder |

### Reglas de negocio
RN-001 a RN-011 ✅ implementadas (identificador único, campos mínimos, autenticación, permisos por rol,
historial de estados, cierre con solución, asignación solo por personal autorizado, prioridades configuradas,
visibilidad por rol, límites de adjuntos, reportes solo para líder y admin).
**RN-012 (datos personales) 🟡:** hay aviso y aceptación al registrarse (Ley 1581, se guarda la fecha) y solo se piden datos necesarios.
Falta lo que depende de la organización: política de conservación y eliminación, y enlazar la política de tratamiento oficial.

### Requerimientos no funcionales

| ID | Estado | Comentario |
|---|:-:|---|
| RNF-001 Usabilidad | 🟡 | Formularios con ayudas y prioridad sugerida en vivo. **Falta validarlo con usuarios reales** |
| RNF-002 Seguridad | ✅ | Contraseñas con bcrypt, sesiones revocables, CSP estricta, límite de intentos, consultas parametrizadas |
| RNF-003 Confidencialidad | ✅ | Filtro de visibilidad en servidor; un ticket ajeno responde 404 (no revela que existe) |
| RNF-004 Integridad | ✅ | Claves foráneas, transacciones, control de concurrencia al cambiar un ticket (409 si cambió) |
| RNF-005 Rendimiento < 3 s | ❌ | **No medido.** Hay índices y paginación, pero no se probó con volumen real ni con MySQL |
| RNF-006 Disponibilidad | ❌ | Decisión de despliegue |
| RNF-007 Compatibilidad | 🟡 | Probado en Chromium (base de Chrome y Edge). **Firefox no se probó** |
| RNF-008 Mantenibilidad | ✅ | Código modular por rutas/vistas, comentado, con pruebas |
| RNF-009 Copias de seguridad | 🟡 | Procedimiento documentado en el README; **definir responsable/frecuencia y probar la restauración** |
| RNF-010 Trazabilidad | ✅ | Historial por ticket + auditoría general |
| RNF-011 Escalabilidad | 🟡 | Sin estado en el servidor salvo el límite de intentos (en memoria). Para varias instancias habría que moverlo |
| RNF-012 Protección de datos | 🟡 | Ver RN-012 |

Interfaz: estados y prioridades llevan **símbolo + texto** (no dependen solo del color), diseño adaptable (verificado a 390 px sin desbordes),
todos los campos con etiqueta (verificado), elementos HTML nativos con foco visible y enlace "Saltar al contenido" (la navegación solo con teclado y los lectores de pantalla no se probaron explícitamente).

## 3. Decisiones que tomé y que conviene confirmar con los interesados

1. **El técnico ve sus casos *y la cola sin asignar*.** El documento dice "consultar casos asignados"; sin ver la cola no podría tomar casos nuevos. Si prefieren que solo vea los asignados, es un cambio de una línea en `src/lib/perms.js`.
2. **El líder supervisa pero no gestiona:** lee todo, asigna, comenta y ve reportes; no cambia estados ni soluciones.
3. **Al avanzar el estado de un caso sin técnico, quien lo gestiona lo toma** (queda en el historial).
4. **Si el caso estaba "En espera del usuario" y el solicitante responde, vuelve a "En proceso".**
5. **El registro público sigue activo** (crea solo solicitantes). El documento habla de que el administrador crea cuentas: pon `ALLOW_SELF_REGISTER=false` si así lo prefieren.
6. **Contraseñas:** mínimo 8 caracteres con letra y número (el documento no define la política).
7. **Hora:** se guarda en UTC y se muestra en la hora del navegador; los cortes de reportes usan `TZ_OFFSET_MINUTES` (Colombia).

## 4. Qué se verificó y qué NO

**Verificado:**
- 77 pruebas automáticas (unitarias + API completa) pasan. Hice **prueba de mutación**: reintroduje a propósito el defecto que tumbaba el servidor (la suite lo detectó) y quité la visibilidad del técnico en el listado (al principio **no** lo detectó; cerré ese hueco y ahora sí).
- 5 recorridos de extremo a extremo en un navegador **Chromium real** (3 de la v2.0 y 2 del panel nuevo): registro, creación con adjunto, atención del técnico, notas internas, reapertura, administración, reportes, descarga de CSV, filtros, vista móvil y cierre con confirmación. **0 errores de consola, 0 violaciones de la CSP, 0 excepciones JS.** Un intento de XSS en el título se muestra como texto inofensivo.
- Esto encontró **tres defectos reales de interfaz** que ya están corregidos: pérdida del filtro "abiertas" al filtrar, desborde horizontal en móvil y falta de confirmación al cerrar.

**NO verificado (hazlo antes de producción):**
- **MySQL real.** Las pruebas usan SQLite como sustituto: validan la lógica, no la sintaxis específica de MySQL. Las consultas son estándar y evité funciones propias de MySQL, pero **ejecuta `database.sql` y recorre la aplicación una vez en tu servidor**.
- `scripts/create-admin.js` (necesita MySQL).
- Firefox y Safari; lectores de pantalla; pruebas con usuarios reales.
- Carga y rendimiento (RNF-005); HTTPS; restauración de copias de seguridad.

## 5. Pendiente / fuera de esta versión
Grupos de soporte (RF-009) · correo electrónico (RF-016) · exportar PDF (RF-023) · política de conservación y eliminación de datos (RN-012) ·
migración de datos desde la v1 · guía de usuario (el documento la recomienda) · SLA y alertas por vencimiento (no pedidos en el documento).
