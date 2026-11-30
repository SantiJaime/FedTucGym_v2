# FedTucGym – Sistema de torneos

Aplicación web para gestionar los torneos de gimnasia de la Federación de Tucumán. Los gimnasios administran sus alumnos y los inscriben a torneos, el administrador crea torneos y usuarios, y los jueces cargan los puntajes en una hoja de Google Sheets.

La interfaz y los mensajes de error están en español.

## Contenido

- [Funcionalidades](#funcionalidades)
- [Tecnologías](#tecnologías)
- [Arquitectura](#arquitectura)
- [Estructura del repositorio](#estructura-del-repositorio)
- [Puesta en marcha](#puesta-en-marcha)
- [Reglas de negocio](#reglas-de-negocio)
- [Autenticación y seguridad](#autenticación-y-seguridad)
- [API](#api)
- [Base de datos](#base-de-datos)
- [Integración con Google Sheets](#integración-con-google-sheets)
- [Tareas programadas](#tareas-programadas)
- [Despliegue](#despliegue)
- [Limitaciones conocidas](#limitaciones-conocidas)

## Funcionalidades

Hay tres roles. Cada gimnasio es un usuario del sistema.

| Pantalla | Ruta | Administrador | Gimnasio | Juez |
| --- | --- | :-: | :-: | :-: |
| Iniciar sesión | `/` | ✔ | ✔ | ✔ |
| Menú principal | `/inicio` | ✔ | ✔ | ✔ |
| Mi cuenta | `/mi-cuenta` | ✔ | ✔ | ✔ |
| Alumnos: alta, edición, baja y filtros | `/alumnos` | ✔ | ✔ (propios) | |
| Inscripción a torneos | `/inscripcion-torneos` | ✔ | ✔ (propios) | |
| Carga de puntajes del próximo torneo | `/puntajes` | ✔ | | ✔ |
| Puntajes de torneos anteriores | `/historial-puntajes` | ✔ | ✔ | ✔ |
| Crear y eliminar torneos | `/admin-torneos` | ✔ | | |
| Crear usuarios | `/crear-usuario` | ✔ | | |

## Tecnologías

**Backend**: Node.js, Express 5, TypeScript (ESM), PostgreSQL con `pg` y SQL escrito a mano (sin ORM), Zod, JWT, `bcryptjs`, `helmet`, `morgan`. Se empaqueta con esbuild.

**Frontend**: React 19, TypeScript, Vite 8, React Router 7, Tailwind CSS 4, Headless UI, iconos Lucide, Formik + Yup y React Hook Form, Sonner y SweetAlert2.

**Infraestructura**: Vercel (frontend, API y tareas programadas en un mismo proyecto), PostgreSQL en Supabase y Google Apps Script para las hojas de puntajes.

## Arquitectura

```
Navegador
   │  mismo dominio
   ▼
Vercel ──── /api/*  ──► Backend Express ──► PostgreSQL (Supabase)
   │                          │
   │                          └──────────► Google Apps Script ──► Google Sheets
   └──────  resto   ──► SPA de React

Vercel Schedules ──► /api/cron/*
```

En producción el frontend y la API comparten dominio, así que no se usa CORS. En desarrollo corren en puertos distintos y el backend habilita CORS solo para `http://localhost:5173`.

### Backend

Capas: `routes → controllers → services → pool de PostgreSQL`, con la validación de entrada en `schemas/` (Zod).

- Los controllers validan con `DTO.parse(...)`. Express 5 envía los errores asíncronos al middleware `errorHandler`.
- `errorHandler` traduce errores de Zod, JWT, PostgreSQL y del parser del cuerpo. Los errores de negocio pueden lanzarse como `AppError`.
- Respuestas de éxito: `{ message, <datos> }`. Respuestas de error: `{ error }`, a veces con `status` o `redirect`.

### Frontend

Cada dominio sigue el mismo recorrido: `pages → hooks → helpers → API`.

- El estado global usa React Context.
- Todas las llamadas pasan por `request()` (`helpers/authQueries.ts`), que envía las cookies, renueva la sesión una vez ante un 401 y convierte cualquier fallo en un error con mensaje en español.
- Las páginas se cargan bajo demanda (`React.lazy`) y se protegen por rol con `PrivateRoutes`.
- Los componentes de interfaz propios están en `components/ui/`.

## Estructura del repositorio

Son dos proyectos npm independientes, sin workspace.

```
.
├── backend/
│   ├── server.mjs          # entrada en Vercel (reexporta dist/app.mjs)
│   └── src/
│       ├── app.ts          # aplicación Express
│       ├── index.ts        # servidor local
│       ├── config/         # validación de variables de entorno
│       ├── routes/         # endpoints
│       ├── controllers/
│       ├── services/       # consultas SQL y Google Sheets
│       ├── schemas/        # validación con Zod
│       ├── middleware/     # autenticación y roles
│       ├── errors/
│       ├── database/       # pool de PostgreSQL
│       └── utils/
├── frontend/
│   └── src/
│       ├── pages/          # una por ruta
│       ├── components/
│       ├── context/        # estado global
│       ├── hooks/
│       ├── helpers/        # llamadas a la API
│       ├── validation/     # esquemas de formularios
│       └── types/
└── vercel.json             # servicios, rutas, headers y tareas programadas
```

## Puesta en marcha

### Requisitos

- Node.js 22.12 o superior (los builds se probaron con Node 24).
- Una base PostgreSQL que ya tenga el esquema de la aplicación. El repositorio **no incluye** el esquema ni las migraciones (ver [Base de datos](#base-de-datos)).
- Un Apps Script desplegado como aplicación web, para probar la integración con Google Sheets.

### Backend

Antes de arrancar, creá `backend/.env`. El servidor falla al iniciar si falta alguna variable requerida.

| Variable | Requerida | Descripción |
| --- | :-: | --- |
| `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE` | ✔ | Conexión a PostgreSQL |
| `PGSCHEMA` | ✔ | Schema de la aplicación |
| `JWT_SECRET` | ✔ | Firma del access token |
| `JWT_REFRESH_SECRET` | ✔ | Firma del refresh token |
| `COOKIE_SECRET` | ✔ | Firma de las cookies |
| `NODE_ENV` | ✔ | `development` o `production` |
| `SHEETS_SCRIPT_URL` | ✔ | URL de la aplicación web de Apps Script |
| `SHEETS_SECRET` | ✔ | Secreto compartido con el Apps Script |
| `CRON_SECRET` | ✔ | Autoriza los endpoints de tareas programadas |
| `PORT` | | Puerto local; por defecto 3000 |

```bash
cd backend
npm install
npm run dev        # http://localhost:3000
```

Con `NODE_ENV=production` el backend no define el `search_path`: el rol de la base de datos debe tenerlo configurado. Fuera de producción lo toma de `PGSCHEMA`.

### Frontend

Para desarrollo local, creá `frontend/.env`:

```dotenv
VITE_URL_BACK_DEPLOY=http://localhost:3000/api
```

Si la variable no está definida, el frontend usa `/api`, que es lo correcto en producción.

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

### Comandos

| Proyecto | Comando | Qué hace |
| --- | --- | --- |
| backend | `npm run dev` | Servidor con recarga automática |
| backend | `npm run build` | Chequea tipos y genera `dist/app.mjs` |
| frontend | `npm run dev` | Servidor de Vite |
| frontend | `npm run build` | Chequea tipos y genera `dist/` |
| frontend | `npm run lint` | ESLint |
| frontend | `npm run preview` | Sirve el build localmente |

El proyecto no tiene pruebas automáticas.

## Reglas de negocio

### Categorías

La categoría depende de la edad que el alumno tiene **al 31 de diciembre del año en curso**.

| Id | Categoría | Edad |
| :-: | --- | --- |
| 7 | Pulgas | 2 a 5 |
| 1 | Pre mini | 6 a 7 |
| 2 | Mini | 8 a 9 |
| 3 | Pre infantil | 10 a 11 |
| 4 | Infantil | 12 a 13 |
| 5 | Juvenil | 14 a 15 |
| 6 | Mayores | 16 o más |

No se pueden registrar menores de 2 años. Una tarea anual actualiza las categorías.

### Niveles

Escuelita, 1-B, 1-A y del 2 al 10 (ids 1 a 12). La lista está en `frontend/src/constants/const.ts` y sus ids deben coincidir con los de la base de datos.

### Torneos e inscripciones

- Un torneo tiene nombre, fecha de inicio, fecha de fin y último día de inscripción.
- Al crearlo se exige: último día de inscripción **anterior** al inicio, e inicio anterior o igual al fin. No se aceptan fechas pasadas.
- Al actualizarlo por la API, el último día de inscripción se recalcula como 15 días antes del inicio.
- Un gimnasio puede inscribir o dar de baja a sus alumnos hasta el último día de inscripción inclusive. El administrador también puede hacerlo después.
- Para las inscripciones y los listados de torneos, "hoy" se calcula en la zona `America/Argentina/Buenos_Aires`.
- El sistema contempla inscripciones pagadas, pero hoy ninguna pantalla ni endpoint registra pagos. No se borran inscripciones impagas.

## Autenticación y seguridad

- El inicio de sesión crea dos cookies `httpOnly`, firmadas, `SameSite=Lax` y `Secure` en producción: `accessToken` y `refreshToken`.
- El access token dura hasta 1 hora. El refresh token dura 24 horas, se guarda hasheado (SHA-256) en la base y se rota en cada renovación sin extender el vencimiento original.
- Cerrar sesión revoca el refresh token. Un access token ya emitido sigue siendo válido hasta vencer.
- Las contraseñas se guardan con bcrypt.
- Hay límite de intentos de inicio de sesión: 5 fallos por IP y cuenta, y 20 por IP, cada 15 minutos. Requiere la tabla `login_attempts`.
- Un gimnasio solo puede ver y modificar sus propios alumnos e inscripciones.
- La exportación a Sheets neutraliza los textos que podrían interpretarse como fórmulas.
- El registro de peticiones omite el query string, que puede llevar nombres y DNI.
- Los headers de seguridad del frontend, incluida la política CSP, están en `vercel.json`.

**La aplicación maneja datos personales, en gran parte de menores.** No subas al repositorio archivos `.env`, volcados de la base ni capturas con datos reales.

## API

Todas las rutas llevan el prefijo `/api`. Roles: **A** Administrador, **G** Gimnasio, **J** Juez. Los listados paginados usan `?page=` (desde 1).

### Usuarios: `/api/users`

| Método y ruta | Acceso | Descripción |
| --- | --- | --- |
| `POST /login` | público | Inicia sesión con `full_name` y `password` |
| `POST /logout` | público | Cierra sesión |
| `POST /refresh-token` | sesión | Renueva la sesión |
| `GET /me` | sesión | Usuario actual |
| `GET /` | A | Lista de usuarios |
| `GET /:id` | A, J | Un usuario |
| `GET /role/:rid` | A | Usuarios de un rol |
| `POST /` | A | Crea un usuario: `full_name`, `password` (mínimo 8), `id_role` |
| `PATCH /:id` | A, G, J | Cambia el nombre (el propio; el administrador, cualquiera) |
| `DELETE /:id` | A | Elimina un usuario |

### Alumnos: `/api/members`

| Método y ruta | Acceso | Descripción |
| --- | --- | --- |
| `GET /:gid` | A, G | Alumnos de un gimnasio, de a 20. Filtros: `full_name`, `id_category`, `id_level`, `dni` |
| `GET /:gid/:mid` | A, G | Un alumno |
| `POST /` | A, G | Crea un alumno: `full_name`, `birth_date`, `dni`, `id_gym`, `id_level` |
| `PATCH /:id` | A, G | Actualiza un alumno |
| `DELETE /:id` | A, G | Elimina un alumno |
| `POST /:mid/tournament/:tid` | A, G | Inscribe un alumno a un torneo |

### Torneos: `/api/tournaments`

| Método y ruta | Acceso | Descripción |
| --- | --- | --- |
| `GET /date` | A, G, J | Torneos con inscripción abierta |
| `GET /date/past` | A, G, J | Torneos con inscripción cerrada, de a 10 |
| `GET /:id` | A, G | Nombre de un torneo |
| `POST /` | A | Crea: `name`, `startDate`, `endDate`, `inscription_date_end` (`YYYY-MM-DD`) |
| `PUT /:id` | A | Actualiza |
| `DELETE /:id` | A | Elimina |
| `GET /:tid/category/:cid/level/:lid` | A, J | Inscriptos, de a 20 |
| `GET /:tid/category/:cid/level/:lid/gym/:gid` | A, G | Inscriptos de un gimnasio |
| `GET /not-in/:tid/category/:cid/level/:lid/gym/:gid` | A, G | Alumnos disponibles para inscribir |
| `DELETE /:tid/member/:mid` | A, G | Da de baja una inscripción |
| `GET /:tid/sheets` | A, G, J | URL de la hoja de puntajes del torneo |
| `POST /:tid/sheets` | A | Exporta los inscriptos a Google Sheets |

### Tareas programadas: `/api/cron`

Requieren `Authorization: Bearer <CRON_SECRET>`.

| Método y ruta | Descripción |
| --- | --- |
| `GET /ping` | Consulta mínima a la base de datos |
| `GET /export` | Exporta los torneos cerrados que faltan |
| `GET /categories` | Recalcula las categorías |

## Base de datos

PostgreSQL, en un schema propio. El esquema vive en la base de datos y no está versionado en este repositorio: para montar un entorno nuevo hace falta una copia.

- **Tablas principales**: `users`, `members`, `tournaments`, `members_tournaments`, `refresh_tokens`, `login_attempts`.
- **Vistas**: `members_view`, `users_view`.
- **Funciones**: `get_users_by_full_name`, `get_members_tournaments_by_gym`, `get_members_tournaments_by_category_and_level`, `get_available_members_for_tournament`, `get_registered_members_by_tournament`.
- **Procedimiento**: `actualizar_todas_las_categorias`.

Buena parte de la lógica de consulta está en esas vistas y funciones: cambiar ciertos listados implica modificar la base, no solo el código.

Las fechas de los torneos usan el tipo `daterange`. El backend lee las columnas `date` como texto para evitar desfases de zona horaria.

## Integración con Google Sheets

Los puntajes se gestionan por completo en Google Sheets; el backend no los guarda. El código del Apps Script no está en este repositorio.

1. El backend envía por `POST` a `SHEETS_SCRIPT_URL` un cuerpo con `secret`, `tournamentName` y `membersTournaments` (los inscriptos).
2. El script valida `secret` contra su propiedad `SHEETS_SECRET`.
3. Si sale bien, responde con un campo `url`. Apps Script puede responder 200 aun cuando rechaza la llamada, así que el backend considera fallida una respuesta sin `url`.
4. Para abrir una hoja, la aplicación usa `<SHEETS_SCRIPT_URL>?sheet=<nombre del torneo>`.

## Tareas programadas

Se declaran en la clave `schedules` de `vercel.json` ([Vercel Schedules](https://vercel.com/docs/schedules), en beta). Los horarios son de Argentina.

| Nombre | Expresión | Cuándo | Qué hace |
| --- | --- | --- | --- |
| `ping-db` | `0 */6 * * *` | Cada 6 horas | Genera actividad para reducir el riesgo de que Supabase pause el proyecto |
| `export-sheets` | `0 3 * * *` | Todos los días a las 03:00 | Exporta los torneos con inscripción cerrada y sin exportar |
| `update-categories` | `0 2 1 1 *` | 1 de enero a las 02:00 | Recalcula las categorías |

- En el plan Hobby pueden demorarse hasta unos 15 minutos.
- Se pueden consultar y lanzar a mano desde **Schedules** en el panel de Vercel.
- `export-sheets` marca cada torneo exportado (`exported_at`) y reintenta al día siguiente los que fallan. Responde 200 aunque falle la exportación de un torneo: el error queda en los logs.
- El ping no garantiza que el plan gratuito de Supabase no pause el proyecto.

## Despliegue

`vercel.json` define el proyecto de Vercel como dos [servicios](https://vercel.com/docs/services):

- `backend`: Express, con `npm run build` y entrada `server.mjs`.
- `frontend`: Vite, con la regla para que las rutas internas carguen `index.html`.

Las peticiones a `/api/*` van al backend y el resto al frontend.

Para desplegar:

1. Cargá en Vercel las variables del backend, en el entorno de producción.
2. Mergeá a `main`.
3. Verificá en el panel que el despliegue termine bien y que aparezcan los tres schedules.

Un cambio en las variables de entorno recién se aplica con un despliegue nuevo.

## Limitaciones conocidas

- No hay pruebas automáticas ni integración continua.
- El esquema y las migraciones de la base no están versionados.
- No existe forma de registrar pagos de inscripciones.
- `DELETE /api/users/:id` consulta una columna que no coincide con la tabla y probablemente falle.
- Al editar un alumno, el código no recalcula su edad ni su categoría.
- Al editar un torneo por la API, la fecha de fin queda fuera del rango guardado.
- `npm start` en el backend apunta a `dist/index.js`, que el build actual no genera.
- Queda código sin uso del sistema anterior de puntajes.
