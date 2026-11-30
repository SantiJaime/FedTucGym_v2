# FedTucGym – Sistema de torneos

Aplicación web para gestionar torneos de gimnasia de la federación (Tucumán): gimnasios inscriben alumnos a torneos, jueces cargan puntajes, el administrador crea torneos y usuarios. UI y mensajes de error en **español**; el código mezcla español/inglés (`puntaje`, `Gimnasio`, `Alumnos`, `calcularEdadYCategoriaAl31Dic`).

No es un monorepo con workspace: dos proyectos npm independientes en un mismo repo git (GitHub, rama `main`; el repo es **público**), **sin tests**. El esquema de Postgres vive solo en la BD y `backend/sql/` está en `.gitignore` (solo local). Descripción completa para personas en `README.md`.

```
backend/   Express 5 + TypeScript (ESM) + pg (SQL a mano, sin ORM)
frontend/  React 19 + Vite 8 + TypeScript + Tailwind 4
```

## Comandos

Backend (`cd backend`):
- `npm run dev` → `tsx watch src/index.ts`
- `npm run build` → chequea tipos (TS 7, `--noEmit`) y empaqueta con esbuild en `dist/app.mjs`; Vercel entra por `server.mjs`. `npm start` apunta a `dist/index.js`, que ya no se genera; `fix_imports.js` quedó sin uso.
- Variables requeridas (ver `src/config/env.ts`, falla al arrancar si falta alguna): `PGHOST PGPORT PGUSER PGDATABASE PGPASSWORD PGSCHEMA JWT_SECRET JWT_REFRESH_SECRET COOKIE_SECRET NODE_ENV SHEETS_SCRIPT_URL SHEETS_SECRET CRON_SECRET`; `PORT` (3000) opcional. `.env.example` está incompleto. No leer ni commitear `backend/.env`.

Frontend (`cd frontend`):
- `npm run dev` (Vite, puerto 5173), `npm run build` (`tsc -b && vite build`), `npm run lint`
- `.env`: `VITE_URL_BACK_DEPLOY` es opcional y por defecto vale `/api`; en local apuntar a `http://localhost:3000/api`. `VITE_URL_BACK_LOCAL` no se usa. Deploy: `vercel.json` **en la raíz** (`services` backend y frontend, rewrites, headers y `schedules`).

## Dominio

- **Roles**: `Administrador`, `Gimnasio`, `Juez`. Un *gimnasio es un usuario* (`users` con rol Gimnasio): `id_gym == userId`.
- **Members** = alumnos de un gimnasio (`full_name, birth_date, dni, id_gym, id_level, age, id_category`).
- **Categorías** (id): 1 Pre mini (6-7), 2 Mini (8-9), 3 Pre infantil (10-11), 4 Infantil (12-13), 5 Juvenil (14-15), 6 Mayores (16+), 7 Pulgas (2-5). Edad calculada **al 31 de diciembre del año en curso** (`backend/src/utils/categories.ts`). Se guardan `age` e `id_category` en la tabla; el schedule anual `update-categories` (1 ene 02:00 de Argentina, `/api/cron/categories`) llama al procedimiento SQL `actualizar_todas_las_categorias()`.
- **Niveles** (id 1-12): Escuelita, 1-B, 1-A, 2 … 10. Listas duplicadas en `frontend/src/constants/const.ts` (los ids deben coincidir con la BD).
- **Tournaments**: `name`, `date_range` (tipo Postgres `daterange`, `[start,end]`), `inscription_date_end`. Regla: `inscription_date_end < startDate <= endDate`. En `update`, `inscription_date_end` se recalcula como `startDate - 15 días`.
- **members_tournaments**: inscripción (`paid`, `scored`). La limpieza automática de inscripciones **no pagas** está **pausada** (ver S4): ningún flujo marca `paid = true`. Los gimnasios solo pueden inscribir o dar de baja hasta `inscription_date_end` inclusive; el Administrador puede hacerlo después.
- **Puntajes**: se gestionan íntegramente en Google Sheets vía `services/sheets.service.ts`; el backend ya no guarda ni sirve puntajes (el sistema anterior con tabla `puntajes`, `scores.service`/`scores.controller` y endpoints `/puntajes` está **deprecado**).
- Zona horaria de "hoy": `America/Argentina/Buenos_Aires`.
- **Google Sheets**: los jueces puntúan en una hoja de cálculo (Apps Script web app, `SHEETS_SCRIPT_URL`). `POST /tournaments/:tid/sheets` envía inscriptos al script; `GET /tournaments/:tid/sheets` devuelve `{scriptUrl}?sheet=<nombre>` para abrir la hoja. El schedule diario `export-sheets` (03:00 de Argentina, `/api/cron/export`) exporta los torneos con inscripción cerrada y `exported_at` nulo; si Sheets falla, reintenta al día siguiente.

## Backend (`backend/src`)

Capas: `routes → controllers → services → pg pool`, validación con Zod en `schemas/`.

- `app.ts` (exporta `app`, sin `listen`): Express, `helmet`, CORS **solo fuera de producción** (`http://localhost:5173`), `cookie-parser` con secreto (cookies **firmadas**), morgan. Rutas bajo `/api`: `/api/users`, `/api/tournaments`, `/api/members`, `/api/cron`. `trust proxy = 1` para obtener la IP real. `index.ts` hace `listen` solo en local; en Vercel `server.mjs` reexporta `dist/app.mjs`. Los paths de este documento van con el prefijo `/api`.
- `routes/cron.routes.ts`: `GET /api/cron/ping` (`SELECT 1`), `/export` y `/categories`, protegidos con `Authorization: Bearer <CRON_SECRET>`.
- **Schedules de Vercel** (clave `schedules` de `vercel.json`, beta; **no** `crons`), en hora de `America/Argentina/Buenos_Aires`: `ping-db` `0 */6 * * *`, `export-sheets` `0 3 * * *`, `update-categories` `0 2 1 1 *`. Hobby permite hasta cada 15 min. `ping-db` existe porque Supabase pausó la BD el 2026-11-30 pese a una consulta diaria; falta confirmar que cada 6 h alcance. Se ven y ejecutan a mano en el panel (Schedules). Los logs de Hobby duran 1 hora.
- Roles: usar siempre el enum `Role` de `constants/const.ts` (`Role.ADMIN`, `Role.GIMNASIO`, `Role.JUEZ`), nunca strings literales.
- `database/db.config.ts`: `Pool` con `search_path=PGSCHEMA` solo fuera de producción (en producción depende del rol); parser de tipo `DATE` devuelve string crudo (evita desfase de TZ).
- `services/index.service.ts`: instancia singleton de cada servicio (`userService`, `membersService`, `tournamentService`, `sheetsService`); los controllers importan de acá.
- **La lógica pesada está en SQL de la BD**: vistas `members_view`, `users_view`; funciones `get_members_tournaments_by_gym`, `get_members_tournaments_by_category_and_level`, `get_available_members_for_tournament`, `get_members_tournaments`, `get_registered_members_by_tournament`, `get_users_by_full_name`; procedimiento `actualizar_todas_las_categorias`. Tablas: `users`, `members`, `tournaments`, `members_tournaments`, `refresh_tokens`. Para cambiar estas consultas hay que tocar la BD, no solo el repo. Los resultados paginados traen `total_count`; el tamaño de página es **20** fijo.
- Excepción: filtros de alumnos por gimnasio se arman dinámicamente en `utils/utils.ts` (`buildMembersQuery` / `buildCountMembersQuery`, parametrizados).
- **Auth** (`middleware/auth.ts`, `refreshAuth.ts`, `utils/jwt.config.ts`): login (`POST /users/login`) valida con `bcryptjs` y setea dos cookies `httpOnly` firmadas: `accessToken` (JWT con `JWT_SECRET`, 1 h) y `refreshToken` (JWT con `JWT_REFRESH_SECRET`, 24 h, guardado **hasheado SHA-256** en `refresh_tokens`). `authMiddleware([roles])` lee la cookie, verifica y deja `req.user = {userId, role, full_name}` (tipado en `types/express.d.ts`). `POST /users/refresh-token` valida el refresh contra la BD, emite nuevo access y **rota** el refresh conservando el vencimiento original (el anterior vale 30 s más para peticiones simultáneas). `logout` revoca el refresh en la BD; el access ya emitido sigue siendo válido hasta vencer. Login limitado a 5 fallos por IP+cuenta y 20 por IP cada 15 min (tabla `login_attempts`, SQL en `backend/sql/`). Cookies: `COOKIE_OPTIONS` de `constants/const.ts` (`httpOnly`, `signed`, `sameSite: lax`, `secure` en producción) más `maxAge`; se borran con `clearAuthCookies`.
- Autorización por recurso: un Gimnasio solo puede ver/operar sus propios datos. Las operaciones sobre un alumno pasan `gymScope(req)` (`utils/utils.ts`; `null` = Administrador) al service, que filtra por `id_gym` en el SQL: un recurso ajeno responde 404.
- Convención de controllers: validar con `DTO.parse(...)` (sin `safeParse` ni `if`): el `ZodError` llega a `errorHandler`, que lo responde 400 con `parseErrors` (une issues en un string). Errores `{ status, error }`, éxito `{ message, <entidad> }`. **No usar `try/catch` genéricos**: Express 5 reenvía los errores async a `errorHandler` (último middleware en `app.ts`), que traduce códigos de Postgres, JWT, Zod y body parser, y responde `{ status, error }`. Para errores de negocio, lanzar `AppError` (`AppError.notFound(...)`, `.conflict(...)`, etc.). Nunca registrar `err.detail` de Postgres: puede contener DNI. Params de URL se convierten con `Number()` antes de validar con `IdDTO`.
- Tipos globales sin import en `types/types.d.ts` (`FullMemberInfo`, `UserResponse`, `CategoryID`, `CreateMember`…).

### Endpoints (resumen; roles: A=Administrador, G=Gimnasio, J=Juez)
- `/users`: `GET /` (A), `GET /me` (sin middleware, valida cookie adentro), `GET /:id`, `GET /role/:rid` (A), `POST /` crear usuario (A), `POST /login`, `POST /logout`, `POST /refresh-token`, `PATCH /:id` (nombre), `DELETE /:id` (A)
- `/members` (A,G): `GET /:gid` (filtros `full_name,id_category,id_level,dni,page`), `GET /:gid/:mid`, `POST /`, `POST /:mid/tournament/:tid`, `PATCH /:id`, `DELETE /:id`
- `/tournaments`: `GET /date` próximos con inscripción abierta, `GET /date/past` paginados de a 10 (A,G,J), `GET /:tid/category/:cid/level/:lid` inscriptos (A,J), `GET /:tid/category/:cid/level/:lid/gym/:gid` inscriptos del gimnasio (A,G), `GET /not-in/:tid/category/:cid/level/:lid/gym/:gid` alumnos disponibles, `GET /:tid/sheets` (A,G,J), `POST /:tid/sheets` (A), `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id` (A), `DELETE /:tid/member/:mid` (A,G)
- `/puntajes`: **desmontado** (reemplazado por Google Sheets). Quedan sin uso `scores.routes`, `scores.controller`, `scores.service` y las funciones de puntajes del frontend; no usar ni extender. `redirectToGoogleSheets` (`scoresQueries`) y `handleRedirect` (`useScores`) **sí se usan**.

## Frontend (`frontend/src`)

Estructura por capas, todas con el mismo patrón:

`pages/` (una por ruta) → `hooks/useX.ts` (lógica + toasts + estado) → `helpers/xQueries.ts` (fetch) → backend.

- `main.tsx`: `BrowserRouter` + `Providers` (`UserProvider > GymsProvider > MembersProvider > TournamentsProvider > MembersTournamentsProvider`).
- **Auth en cliente**: `UserProvider` llama `getMe()` al montar (`isInitializing`). `PrivateRoutes` (props `role[]`) redirige a `/` si no hay usuario y a `/inicio` si el rol no alcanza. Rutas en `routes/RoutesView.tsx`: `/` login, `/inicio`, `/mi-cuenta`, `/alumnos` (A,G), `/inscripcion-torneos` (A,G), `/puntajes` (A,J), `/historial-puntajes` (A,G,J), `/admin-torneos` (A), `/crear-usuario` (A).
- **Helpers de red**: todas las llamadas pasan por `request()` en `helpers/authQueries.ts`; **no usar `fetch` directo**. Envía `credentials: "include"`, ante 401 renueva la sesión una sola vez (compartida entre peticiones simultáneas) y reintenta una vez; login y logout usan `auth: false`. Todo error se lanza como `ErrorResponse {error, redirect?}` con un mensaje garantizado. Si `redirect` es true los hooks hacen `handleLogout()`. Mostrar errores con `toast.error(err.error, { id: err.error })` para no duplicarlos. La base es `VITE_URL_BACK_DEPLOY ?? "/api"`, repetida en cada helper.
- **Formularios**: mezcla de Formik+Yup (`FormikInputComp`, `FormComp`) y react-hook-form (`@hookform/resolvers`); esquemas Yup en `validation/`. UI: Tailwind 4 con componentes propios en `components/ui/` (Headless UI), iconos `lucide-react`, SweetAlert2 para confirmaciones, `sonner` para toasts. Ya no hay react-bootstrap ni MUI.
- **Tipos**: interfaces globales ambientales en `types/*.d.ts` (sin import/export), p. ej. `FullMemberInfo`, `Tournament`, `Score`, `Pagination`, `UserRole`, `ErrorResponse`. `UserInfo` está declarada en dos archivos (`types.d.ts` y `userResponses.d.ts`, se fusionan).
- `utils/extraFunctions.ts`: `parseMember` (mapea ids de categoría/nivel a etiquetas usando `constants/const.ts`) y `validateDates` (copia de la del backend).
- Paginación del lado servidor (20 por página); contexto guarda `Pagination {total,page,perPage,totalPages}`.

## Cosas a tener en cuenta / deudas conocidas

- `users.service.ts` todavía usa `id_user` en `DELETE`, mientras que la tabla usa `id`: probablemente hoy falla. Antes de corregirlo, revisar qué pasa con los alumnos del gimnasio borrado (FK o cascada).
- `login` firma el access JWT por 1 h pero la cookie expira a los 30 min; el refresh endpoint pone cookie de 1 h.
- `GET /users/me` no usa `authMiddleware`. `GET /users/:id` lista `"Administrador"` dos veces (probable typo por `"Gimnasio"`).
- `registerToTournament` mapea códigos PG (23505 duplicado, 23503 FK, 23502 not null) a mensajes.
- Archivos con typo en el nombre: `members.shema.ts`, `creareScoreValidatorSchema.ts`.
- `PATCH /members/:id` no recalcula `age` ni `id_category` al cambiar la fecha de nacimiento *(verificar si lo hace un trigger)*.
- `PUT /tournaments/:id` guarda el rango como `[inicio,fin)` y la creación como `[inicio,fin]`: al editar se pierde el último día. El frontend no edita torneos.
- `export-sheets` responde 200 aunque falle la exportación de un torneo; el error queda en los logs.
- Sin tests, sin CI, sin migraciones versionadas.

## Plan de mejoras (auditoría 2026-11-22)

`[x]` hecho · `[ ]` pendiente · *(verificar)* depende de la BD, del Apps Script o de producción, que no están en el repo.

### Seguridad

Crítico:
- [x] **S1. Datos personales expuestos**: `GET /members` y los inscriptos por categoría/nivel permitían a cualquier gimnasio leer nombre, DNI y fecha de nacimiento de alumnos ajenos.
- [x] **S2. Sin control de propiedad al escribir**: un gimnasio podía crear, editar o borrar alumnos ajenos, e inscribirlos o darlos de baja de torneos.
- [x] **S3. Google Sheets sin autenticación**: `GET /:tid/sheets` exige login, el POST envía `secret` desde `SHEETS_SECRET` (requerido) y `doPost` del Apps Script lo valida contra la propiedad `SHEETS_SECRET` antes de tocar la hoja. Probado: un POST sin secreto responde `{"error":"No autorizado"}`. Apps Script responde 200 aunque rechace, por eso `exportTournamentToSheet` falla si la respuesta no trae `url`. Variables cargadas en Vercel (exportación manual probada en producción). *(verificar)* que la implementación vieja del script esté archivada.
- [ ] **S4. Registro de pagos — PENDIENTE DE REVISIÓN**: la limpieza automática de impagas sigue pausada porque ningún flujo del código marca `paid = true`. El usuario recuerda que cada gimnasio registraba sus alumnos pagados, pero falta confirmar cómo (no existe endpoint ni pantalla para eso). No reactivar la limpieza hasta resolverlo.

Alto:
- [ ] **S5. Login sin límite de intentos**: código hecho (límite en BD, compatible con Vercel) y SQL ejecutado por el usuario el 2026-11-22. **Falta** quitar `ignoreMissingAttemptsTable` cuando la tabla exista en todos los entornos.
- [x] **S6. Renombrar usuarios ajenos**: solo el propio usuario o un Administrador, sin nombres duplicados. Corregida la columna en `UPDATE`.
- [x] **S7. Sesiones no revocadas**: logout revoca el refresh token y cada refresh lo rota.
- [x] **S8. Cierre de inscripción aplicado en el backend** para gimnasios, en altas y bajas. El Administrador puede operar después del cierre.
- [x] **S9. API `/puntajes` desmontada.**
- [x] **S10. Inyección de fórmulas en Sheets**: la exportación neutraliza textos que empiezan con `=`, `+`, `-` o `@`. Probado contra un mock; falta confirmarlo en la hoja real.

Medio:
- [x] **S11. Middleware de errores**: `errors/error.middleware.ts` y `errors/app.error.ts`. Las respuestas ya no exponen `error.message` ni detalles de Postgres. Solo lo conserva `scores.controller`, que está desmontado. Un JWT inválido o vencido responde 401 para que el frontend renueve la sesión; 403 queda para falta de permisos.
- [x] **S12.** `morgan` registra solo método, ruta, estado y tiempo: el query string, con DNI y nombres, ya no llega a los logs.
- [x] **S13.** `users_view` no incluye la contraseña (confirmado por el usuario).
- [x] **S14.** `helmet` en el backend, CSP y headers de seguridad en `vercel.json` (raíz), JWT fijado a `HS256` y `localhost` fuera de CORS cuando `NODE_ENV=production`.
- [x] **S15.** `PageDTO` exige página mayor o igual a 1: `page=0` responde 400.
- [ ] **S16. DNI en hoja pública**: la hoja se puede ver con el link y recibe nombre y DNI de inscriptos, muchos menores. Quitar el DNI de la exportación o restringir la lectura a cuentas específicas.

CSRF: en producción no hay CORS; la protección es `SameSite=Lax` en las cookies. No habilitar CORS en producción ni relajar `SameSite` sin otra defensa.

### Rendimiento

- [x] **P1. Bucle infinito en `useGyms`**: un administrador en `/alumnos` consultaba `/users/role/3` sin parar. `handleLogout` y `setUser` ahora son estables.
- [x] **P2. Bucle ante errores en `useTournaments`**: si fallaba `/tournaments/date`, reintentaba indefinidamente.
- [x] **P3. Pool de Postgres**: agregados `pool.on("error")` y timeouts de conexión e inactividad. El timeout de consulta ya no está en el `Pool` (ver M4).
- [x] **P4. Crons**: `sheetsService.exportPendingTournaments`, cron diario a las 03:00 de Argentina (hoy schedule de Vercel, ver M9). SQL `exported_at` ejecutado por el usuario. Volver a ejecutarlo justo antes del deploy: el backend anterior no marca `exported_at` y el job nuevo reexportaría lo que ese backend exportó en el medio. Un torneo ya exportado no se reexporta si después se cambia su fecha; usar la exportación manual.
- [x] **P5. Paginación**: `ORDER BY` estable y `page` respetado en inscriptos por categoría y nivel. Las funciones SQL de inscriptos ordenan por nombre e id (`backend/sql/2026-11-22_pagination_order.sql`, ejecutado por el usuario).
- [x] **P6. Índices**: `backend/sql/2026-11-22_indexes.sql` (7 índices derivados de las consultas reales y medidos con 1 millón de alumnos y 2 millones de inscripciones). El usuario borró `idx_members_tournaments_id_member` e `idx_members_tournaments_id_tournament` por redundantes. `pg_trgm` descartado: la búsqueda por nombre se acota a un gimnasio (5 ms con 2.000 alumnos) y la extensión complica la migración a Supabase. Eliminados `GET /members` y `GET /tournaments`, que devolvían todas las filas y el frontend no usaba.
- [x] **P7. Bundle**: quitados Font Awesome, MUI, Emotion, `npm`, `axios` y `bootstrap-icons`; rutas con `React.lazy` y `LazyBoundary`; imágenes de `public/` de 448 KB a 56 KB.
- [x] **P8. Tablas**: `Alumnos` monta un único modal de edición, solo mientras se usa.

### Migración a Vercel (monorepo) y Supabase

Frontend y API en producción en Vercel, BD en Supabase (estado al 2026-11-30).

Base de datos (hecho según el usuario; la configuración de Supabase no está en el repo):
- [x] **M1. Proyecto Supabase**: creado y en uso (región São Paulo, funciones en `gru1`). El plan gratuito pausa por inactividad (ver schedules).
- [x] **M2. No exponer datos**: schema propio, nunca `public`; no exponerlo en la Data API y activar RLS. Las claves de Supabase no deben llegar al frontend.
- [x] **M3. Copia**: comparar conteos, vistas, funciones y secuencias contra el origen.
- [x] **M4. Rol propio de la app** con permisos mínimos y `ALTER ROLE ... SET search_path` y `statement_timeout`. El código ya no los envía en producción.
- [x] **M5. Conexión**: transaction pooler (puerto 6543), TLS verificado con el certificado de Supabase (sin `rejectUnauthorized: false`) y `max` bajo. El `Pool` no define `ssl` ni `max` en el código.

Aplicación:
- [x] **M6. Monorepo**: `services` en `vercel.json`, API bajo `/api`.
- [x] **M7. Frontend** en el mismo dominio, con rewrite SPA y CSP `connect-src 'self'`.
- [x] **M8. Cookies y CORS**: `SameSite=Lax` y sin CORS en producción.
- [x] **M9. Schedules** funcionando en producción (`export-sheets` completa desde el 2026-11-24). Resolver S4 antes de activar cualquier limpieza.
- [x] **M10. Exportación a Sheets**: timeout para respetar el límite de duración de las funciones. El `fetch` de `sheets.service.ts` no define uno.
- [x] **M11. Variables** cargadas en Vercel.
- [x] **M12. Corte**: pasaje a producción.

SQL local en `backend/sql/`: `login_attempts`, `pagination_order`, `indexes` (de a una sentencia) y `exported_at`. *(verificar)* cuáles están aplicados en producción; `exported_at` lo está, porque la exportación diaria funciona.

## Pruebas manuales pendientes

Cubren S1-S15, P1-P8, el middleware de errores y los mensajes del frontend. Las pruebas automáticas se hicieron con una BD temporal y servicios simulados; estas confirman el comportamiento con el esquema real.

### Preparación

- [x] Usar una **copia de la BD**, no producción: estas pruebas crean, editan y borran datos.
- [x] Ejecutar en el schema de la app `backend/sql/2026-11-22_login_attempts.sql`, `2026-11-22_exported_at.sql`, `2026-11-22_pagination_order.sql` e `2026-11-22_indexes.sql`.
- [x] Ejecutar `npm install` en `backend/` y en `frontend/`, y levantar ambos con `VITE_URL_BACK_DEPLOY` apuntando al backend local.
- [x] Tener cuatro cuentas: Administrador, Gimnasio A, Gimnasio B y Juez, con alumnos en A y B, un torneo con inscripción abierta y otro cerrado.
- [x] Para las pruebas por API, abrir la consola del navegador con la sesión iniciada y definir:

  ```js
  const API = "http://localhost:3000/api";
  const call = (method, path, body) => fetch(API + path, { method, credentials: "include", headers: body ? { "Content-Type": "application/json" } : {}, body: body && JSON.stringify(body) }).then(async (r) => console.log(r.status, await r.json()));
  ```

### Sesión y login (S5, S7)

- [x] Login correcto con cada rol: entra a `/inicio` y ve solo sus opciones.
- [x] Contraseña incorrecta: muestra "Nombre de usuario y/o contraseña incorrectos" una sola vez.
- [x] Seis intentos fallidos con la misma cuenta: el sexto responde "Demasiados intentos fallidos", incluso con la contraseña correcta.
- [x] Tras 15 minutos, o borrando la fila de `login_attempts`, se puede volver a entrar.
- [x] Un login correcto antes del quinto fallo reinicia el contador.
- [x] Borrar la cookie `accessToken` y recargar: la sesión se renueva sola.
- [x] Copiar la cookie `refreshToken`, cerrar sesión y restaurarla: `POST /users/refresh-token` responde 401.
- [x] Con varias pestañas abiertas y sin `accessToken`, recargarlas a la vez: ninguna cierra la sesión.
- [x] Borrar ambas cookies y navegar: vuelve al login.

### Permisos por rol (S1, S2, S6)

Con sesión de **Gimnasio A**, usando un `id` de alumno de B:

- [ ] `call("GET", "/members")` → 404 (endpoint eliminado).
- [ ] `call("GET", "/members/<idB>?page=1")` → 403.
- [ ] `call("GET", "/members/<idA>/<alumnoB>")` → 404.
- [ ] `call("GET", "/tournaments/<tid>/category/<cid>/level/<lid>")` → 403.
- [ ] `call("POST", "/members", { full_name: "Prueba", birth_date: "2016-03-04", id_gym: <idB>, dni: 34567890, id_level: 1 })` → 403.
- [ ] `call("PATCH", "/members/<alumnoB>", { full_name: "Prueba", birth_date: "2016-03-04", id_gym: <idA>, dni: 34567890, id_level: 1 })` → 404 y el alumno no cambia.
- [ ] `call("DELETE", "/members/<alumnoB>")` → 404 y el alumno sigue existiendo.
- [ ] `call("POST", "/members/<alumnoB>/tournament/<abierto>")` → 404.
- [ ] `call("DELETE", "/tournaments/<tid>/member/<alumnoB>")` → 404 y la inscripción sigue.
- [ ] `call("PATCH", "/users/<idAdmin>", { full_name: "Prueba" })` → 403.
- [ ] Renombrarse con el nombre de otro usuario → 404 "nombre ya en uso".
- [ ] Renombrarse con un nombre libre → 200 y se puede iniciar sesión con él.

Flujos normales:

- [ ] Gimnasio: crear, editar, filtrar, paginar y borrar sus alumnos.
- [ ] Administrador: elegir un gimnasio en `/alumnos`, ver, editar y borrar sus alumnos.
- [ ] Administrador: crear usuario, y crear y borrar torneos.
- [ ] Juez: abrir `/puntajes` e `/historial-puntajes`; no puede entrar a `/alumnos`.

### Inscripciones (S8)

- [x] Gimnasio inscribe y da de baja un alumno propio en un torneo abierto.
- [x] El último día de inscripción todavía permite ambas acciones (hora de Argentina).
- [x] En un torneo cerrado, por API, el gimnasio recibe 404 "la inscripción ya cerró" al inscribir y al dar de baja.
- [x] El Administrador puede inscribir y dar de baja en un torneo cerrado.
- [x] Inscribir dos veces al mismo alumno → "El alumno ya está registrado en el torneo".
- [x] Las inscripciones impagas **no** se borran durante la noche (S4 pausado).

### Google Sheets (S3, S10, S16)

- [x] `GET /tournaments/<tid>/sheets` sin sesión → 401; con sesión abre la hoja.
- [x] Exportar un torneo como Administrador y comparar los inscriptos con la hoja.
- [x] Revisar `get_registered_members_by_tournament`: si filtra por `paid = true`, la exportación queda incompleta.
- [x] Un alumno llamado `=1+1` aparece como texto en la hoja, no como `2`.
- [x] Al cerrar S3: un POST al script sin `secret` es rechazado y la exportación del backend sigue funcionando.

### Errores y mensajes (S11)

- [ ] `/puntajes` del backend responde 404 (S9).
- [ ] Detener el backend y operar: "No se pudo conectar con el servidor...".
- [ ] Detener Postgres con el backend activo: mensaje de error, y el backend sigue vivo al volver la BD (P3).
- [ ] Ninguna respuesta de error muestra nombres de tablas, columnas, SQL, stack traces ni DNI.
- [ ] Los logs del backend no contienen el `detail` de Postgres ni valores de DNI.

### Rendimiento (P1, P2)

- [x] Como Administrador en `/alumnos`, la pestaña Network no muestra llamadas repetidas a `/users/role/3`.
- [x] Con el backend caído en `/admin-torneos`, las peticiones se detienen y no se acumulan toasts.

### Exportación, paginación y pantallas (P4-P8)

- [x] Tras el SQL de `exported_at`, los torneos ya cerrados tienen fecha en esa columna y los abiertos la tienen vacía.
- [x] Con un torneo de prueba cerrado ayer y `exported_at` vacío, a las 03:00 aparece en la hoja y la columna se completa. La noche siguiente no se duplica.
- [x] Tras `2026-11-22_pagination_order.sql`, los inscriptos de un torneo aparecen por nombre y ninguno se repite ni falta entre páginas.
- [x] Recorrer todas las páginas de un listado con más de 20 alumnos: ninguno se repite ni falta.
- [x] `/inicio` muestra el menú correcto para cada rol y con el aspecto esperado.
- [x] En `/alumnos`, editar dos alumnos seguidos: cada modal muestra los datos de su fila y guarda bien.
- [x] Crear un alumno desde el botón "Crear alumno" sigue funcionando.
- [x] Network muestra que cada pantalla descarga su archivo al entrar, sin fuentes de Font Awesome.
- [x] Favicon y logos se ven nítidos en navbar, footer, login y registro.

### Logs, headers y paginación (S12, S14, S15)

- [ ] Filtrar alumnos por nombre y DNI: los logs muestran solo la ruta, sin query string.
- [ ] Las respuestas del backend incluyen `X-Content-Type-Options: nosniff` y no incluyen `X-Powered-By`.
- [ ] Con `NODE_ENV=production`, las respuestas no incluyen headers `Access-Control-Allow-*`.
- [ ] Un JWT firmado con otro algoritmo es rechazado con 401.
- [ ] `page=0` responde 400 con un mensaje claro, en alumnos y en torneos pasados.

### Después de desplegar

- [x] La consola del navegador no muestra errores de Content Security Policy en ninguna pantalla.
- [x] Recargar una ruta interna, como `/alumnos`, carga la app y no un 404.
- [x] Las respuestas de Vercel incluyen `Content-Security-Policy`, `X-Frame-Options` y `X-Content-Type-Options`.
- [x] Login, renovación de sesión y logout funcionan entre Vercel y el backend.
- [x] Modales, confirmaciones, toasts, iconos, logos y estilos se ven correctamente.
