# SP Gestión Escolar

<img src="assets/brand/logo.png" alt="Logo de SP Gestión Escolar" width="120">

Sistema de gestión escolar (LMS/SIS) multi-país. Perfiles iniciales: Ecuador e Italia.

## Estado

| Parte | Ubicación | Estado |
|---|---|---|
| Schema y migración inicial | `apps/api/prisma` | Aplicada; incluye los dos índices únicos parciales |
| Motor de calificaciones | `packages/grading-engine` | Funcional, con demo de comprobación |
| Perfiles de país | `apps/api/prisma/seed/country-configs` + `packages/grading-engine/configs` | Ecuador e Italia; reglas por confirmar con la norma vigente |
| API: autenticación y RBAC | `apps/api/src/modules/auth`, `apps/api/src/common` | Implementado y probado |
| API: perfiles de país, años lectivos | `apps/api/src/modules` | Implementado y probado |
| API: usuarios, representantes, grados, materias, cursos, matrículas | `apps/api/src/modules/users`, `apps/api/src/modules/academic` | Implementado y probado |
| API: asistencia, firma de clase, justificativos, archivos | `apps/api/src/modules/attendance`, `apps/api/src/modules/files` | Implementado y probado |
| API: tareas, entregas, calificación con rúbrica, promedio del periodo | `apps/api/src/modules/assignments`, `apps/api/src/modules/gradebook` | Implementado y probado |
| API: libro de calificaciones, cierre de periodo, nota anual, recuperación, conducta, boletín en tiempo real | `apps/api/src/modules/gradebook` | Implementado y probado |
| API: boletín en PDF, incidencias, analítica, panel personal | `docs/api-endpoints.md` | Solo diseño |
| Frontend | `apps/web` | Vacío |

## Puesta en marcha

Requiere Node 22+ y PostgreSQL 16+ instalado (`initdb`, `pg_ctl`). La base local vive en `.pgdata`, puerto 54329.

```bash
npm install
cp .env.example apps/api/.env      # y edita JWT_ACCESS_SECRET y SEED_PASSWORD
initdb -D .pgdata -U sge --auth=trust -E UTF8 --locale=C   # solo la primera vez
npm run db:start
createdb -h localhost -p 54329 -U sge sge_escolar          # solo la primera vez
npm run build
npm run db:deploy
npm run db:seed
npm run start:api                  # http://localhost:3000/api/v1
```

Con Docker en lugar de Postgres local: `docker compose up -d` sustituye a `initdb`, `db:start` y `createdb`.

## Comprobaciones

```bash
npm test          # demo del motor de calificaciones
npm run typecheck
npm run test:api  # 78 comprobaciones; usa su propia base (sge_escolar_test), recreada en cada ejecución
```

## Usuarios de demostración

El seed crea `director.ec@demo.sge.test`, `docente.ec@demo.sge.test` y `director.it@demo.sge.test`.
La contraseña es el valor de `SEED_PASSWORD` en `apps/api/.env`.

## Endpoints implementados

- `GET /health`
- `POST /auth/login` · `POST /auth/refresh` · `POST /auth/logout` · `GET /auth/me`
- `GET /country-configs`
- `POST|GET /academic-years` · `GET|DELETE /academic-years/:id`
- `POST|GET /users` · `GET|PATCH|DELETE /users/:id` · `PUT /students/:studentId/guardians`
- `GET|POST /grade-levels` · `POST /grade-levels/generate`
- `GET|POST /subjects` · `PATCH /subjects/:id`
- `GET|POST /courses` · `GET /courses/:courseId` · `PUT /courses/:courseId/subjects`
- `POST /courses/:courseId/enrollments` · `GET /courses/:courseId/students`
- `POST /files` · `GET /files/:id/download`
- `POST /course-subjects/:id/lesson-sessions`
- `PUT /attendance/bulk` · `GET /courses/:courseId/attendance` · `GET /students/:studentId/attendance`
- `POST|GET /students/:studentId/justifications` · `GET /justifications` · `PATCH /justifications/:id/review`
- `POST|GET /course-subjects/:id/assignments` · `GET|PATCH|DELETE /assignments/:id` · `POST /assignments/:id/publish`
- `PUT /assignments/:id/submission` · `GET /assignments/:id/submissions` · `GET /students/:studentId/assignments`
- `PATCH /submissions/:id/grade` · `PATCH /submissions/:id/return`
- `GET /course-subjects/:id/gradebook` · `POST /course-subjects/:id/grade-items` · `PATCH|DELETE /grade-items/:id` · `PUT /grade-items/:id/grades`
- `PATCH /period-grades/:id/override` · `POST /academic-periods/:id/close`
- `GET /course-subjects/:id/final-grades` · `PUT /final-grades/:id/supplementary`
- `PUT /courses/:courseId/conduct-grades` · `GET /students/:studentId/report`

## Pendientes conocidos

- Activación de cuentas: un usuario creado sin contraseña queda `INVITED` y no puede entrar; falta el flujo de invitación por correo.
- Horario semanal (`PUT /course-subjects/:id/schedule`) e importación de usuarios por CSV.
- Retirar o trasladar una matrícula.
- Reabrir un periodo cerrado (hoy el cierre es definitivo).
- Boletín y actas en PDF.
- Archivos: solo almacenamiento local (`apps/api/uploads`); falta el adaptador S3.
