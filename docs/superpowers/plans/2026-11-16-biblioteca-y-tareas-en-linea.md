# Biblioteca y tareas en línea — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Etapas 1 y 2 del diseño: biblioteca de textos/guías con lector, y tareas con preguntas que el estudiante responde en la página, con autocalificación de las objetivas.

**Architecture:** Módulo NestJS nuevo `library` (modelos `LibraryResource`, `LibraryUnit`) con subida a disco en streaming y enlace firmado de corta duración para leer el PDF en un iframe. Las tareas existentes se amplían con `AssignmentQuestion` y `SubmissionAnswer`; la nota sigue escribiéndose en `Grade` vía el `GradeItem` de la tarea y `GradebookService.recomputePeriodGrade`.

**Tech Stack:** NestJS 11, Prisma 6 (PostgreSQL 16), multer (diskStorage), Next.js 15 App Router, Tailwind v4. Pruebas: scripts `apps/api/test/api/NN-*.mjs` con `helpers.mjs` (`call`, `check`, `setupSchool`, `upload`), ejecutados por `npm run test:api`.

**Spec:** `docs/superpowers/specs/2026-11-16-biblioteca-tareas-pud-design.md` (secciones 5.1 y 5.2).

## Global Constraints

- Multi-institución: toda consulta filtra por `user.institutionId`; un recurso o tarea no visible responde **404**, no 403 (no se revela su existencia).
- Errores con `AppException(status, CODE, mensaje)`; validación 422 con códigos en MAYÚSCULAS como en `assignments.service.ts`.
- Biblioteca: **solo PDF**, límite **200 MB** (`env.maxLibraryUploadBytes = 200 * 1024 * 1024`); el límite de 10 MB de `/files` no cambia.
- La subida de la biblioteca exige `rightsConfirmed: true` (casilla "La institución tiene derecho a usar este material").
- Un estudiante o representante **nunca** ve una guía del docente ni el campo `correct` de una pregunta antes de que su entrega esté `GRADED`.
- Las tareas sin preguntas se comportan exactamente como hoy (las pruebas 04 y 05 siguen pasando sin cambios).
- Toda cadena visible va en `apps/web/src/lib/i18n.ts` en `es` e `it`; estilo «audaz» con los componentes de `components/ui.tsx`.
- Permisos nuevos en `apps/api/src/common/permissions.ts`: `library:read` (todos los roles), `library:write` (TEACHER), `library:manage` (DIRECTOR; SUPER_ADMIN por `ALL`). Tras cambiarlos: `npm run db:seed` en la base de desarrollo (es idempotente) y volver a iniciar sesión.
- git: los commits requieren que el usuario haya aceptado la licencia de Xcode; si `git` falla con ese mensaje, seguir sin commit y avisar.

## Review Focus

1. **Guía del docente pedida por un estudiante o representante** (por id, por listado o por enlace firmado) → 404 en los tres casos.
2. **Respuestas correctas** en `GET /assignments/:id` para el estudiante antes de la calificación → el campo `correct` no aparece.
3. **Libro de 150 MB** → se sube sin cargarlo entero en memoria; uno de 201 MB → 413 `FILE_TOO_LARGE` y no queda archivo temporal en disco.
4. **Docente cambia preguntas con entregas hechas** → tras publicar, las preguntas no se editan (409 `QUESTIONS_LOCKED`).
5. **Enlace firmado caducado o de otro recurso** → 401 `INVALID_FILE_LINK`; el lector pide un enlace nuevo al recargar.

---

## Etapa 1 · Biblioteca

### Task 1: Modelo, migración y permisos de la biblioteca

**Files:**
- Modify: `apps/api/prisma/schema.prisma` (enum `LibraryKind`, modelos `LibraryResource`, `LibraryUnit`; relaciones inversas en `Institution`, `User`, `GradeLevel`, `Subject`, `CourseSubject`, `FileAsset`)
- Create: `apps/api/prisma/migrations/0003_library/migration.sql` (con `npx prisma migrate dev --name library --create-only`, revisado a mano)
- Modify: `apps/api/src/common/permissions.ts`, `apps/api/src/config/env.ts`

**Interfaces:**
- Produces:
  - `enum LibraryKind { STUDENT_TEXT TEACHER_GUIDE }`
  - `LibraryResource { id, institutionId, kind, title, publisher?, edition?, gradeLevelId?, subjectId?, courseSubjectId?, fileId (unique), pageCount?, uploadedById, rightsConfirmed Boolean, isActive Boolean @default(true), createdAt, updatedAt }` → `@@map("library_resources")`, índices `[institutionId, gradeLevelId, subjectId]` y `[courseSubjectId]`.
  - `LibraryUnit { id, resourceId (onDelete: Cascade), number Int, title, startPage Int, endPage Int }` → `@@unique([resourceId, number])`, `@@map("library_units")`.
  - `env.maxLibraryUploadBytes`.

- [ ] **Step 1:** Añadir enum y modelos; `npx prisma validate` → "The schema ... is valid".
- [ ] **Step 2:** Crear la migración `0003_library` y aplicarla a la base de desarrollo con `npm run db:deploy` → "All migrations have been successfully applied".
- [ ] **Step 3:** Añadir los tres permisos y su reparto por rol; `npm run db:seed` → "Seed completado: 5 roles, 20 permisos…".
- [ ] **Step 4:** `npm run typecheck` en la raíz → sin errores.
- [ ] **Step 5:** Commit `feat(api): modelo y permisos de la biblioteca`.

### Task 2: API de la biblioteca

**Files:**
- Create: `apps/api/src/modules/library/library.module.ts`, `library.controller.ts`, `library.service.ts`, `library-visibility.ts`, `library-link.ts`, `dto/library.dto.ts`
- Modify: `apps/api/src/app.module.ts` (registrar `LibraryModule`)
- Test: `apps/api/test/api/07-library.mjs`

**Interfaces:**
- Consumes: modelos de Task 1; `AccessService.isDirector`, `courseTaughtBy`; `env.uploadDir`, `env.jwtAccessSecret`.
- Produces (rutas bajo `/api/v1`):
  - `POST /library/files` (multipart `file`, `library:write`|`library:manage`) → `201 { id, fileName, sizeBytes }`. multer `diskStorage` a `${uploadDir}/tmp`, `limits.fileSize = env.maxLibraryUploadBytes`; tras recibir, comprobar firma `%PDF` leyendo los 4 primeros bytes, mover a `${institutionId}/${uuid}.pdf`, crear `FileAsset`. Si falla, borrar el temporal. Exceso → 413 `FILE_TOO_LARGE`; no PDF → 415 `UNSUPPORTED_FILE_TYPE`.
  - `POST /library/resources` body `CreateLibraryResourceDto { kind, title, publisher?, edition?, gradeLevelId?, subjectId?, courseSubjectId?, fileId, rightsConfirmed, pageCount?, units: UnitDto[] }` → 201 detalle.
  - `PATCH /library/resources/:id` (mismos campos opcionales; `units` reemplaza la lista) → 200 detalle.
  - `DELETE /library/resources/:id` → 204 (archiva: `isActive = false`).
  - `GET /library/resources?kind=&gradeLevelId=&subjectId=` → `LibraryResourceSummary[]` visibles y activos, ordenados por grado y título.
  - `GET /library/resources/:id` → `LibraryResourceDetail` (con `units` ordenadas y `canEdit`).
  - `POST /library/resources/:id/link` → `{ url: "/api/v1/library/files/<token>", expiresAt }`, válido 10 min.
  - `GET /library/files/:token` (`@Public()`) → PDF `inline`, con soporte de `Range` (206) y `Accept-Ranges: bytes`, `Cache-Control: private, no-store`.
  - `visibleResourceWhere(prisma, user): Promise<Prisma.LibraryResourceWhereInput>` en `library-visibility.ts`.
  - `signFileLink(resourceId, userId, expiresAt): string` y `verifyFileLink(token): { resourceId, userId }` en `library-link.ts` (HMAC-SHA256 con `env.jwtAccessSecret`, base64url, comparación con `timingSafeEqual`).

Reglas que el servicio aplica:
- Director: debe dar `gradeLevelId` + `subjectId` o un `courseSubjectId` de su institución. Docente: `courseSubjectId` obligatorio y suyo (`teacherId === user.id`); grado y materia se derivan de él. Falta de alcance → 422 `LIBRARY_SCOPE_REQUIRED`.
- `rightsConfirmed !== true` → 422 `RIGHTS_NOT_CONFIRMED`. `fileId` debe ser un PDF subido por el mismo usuario en su institución y no usado por otro recurso → 422 `FILE_NOT_AVAILABLE`.
- Unidades: `number` único, `1 ≤ startPage ≤ endPage`, y `endPage ≤ pageCount` si se conoce → 422 `INVALID_UNITS`.
- Editar/archivar: director cualquiera de su institución; docente solo los que subió → otro caso 403.
- Visibilidad (`visibleResourceWhere`):
  - Director: todo lo de su institución.
  - Docente: `TEACHER_GUIDE` y `STUDENT_TEXT` cuyo `courseSubject.teacherId` es él, o sin `courseSubjectId` y con (`gradeLevelId`, `subjectId`) dentro de los pares que dicta (calculados antes con una consulta a `CourseSubject` → `course.gradeLevelId`, `subjectId`).
  - Estudiante: solo `STUDENT_TEXT`, del `courseSubject` de un curso donde tiene matrícula ACTIVE, o sin `courseSubjectId` con par (grado, materia) de sus cursos activos.
  - Representante: lo mismo, con los cursos de sus representados.
- El enlace firmado solo se emite si el recurso es visible para el usuario; `GET /library/files/:token` vuelve a comprobar que el recurso sigue activo.

- [ ] **Step 1: Escribir `07-library.mjs`** con `setupSchool('director.ec@demo.sge.test', …)` y un PDF mínimo (`%PDF-1.4…`), comprobando:
  - director sube libro de texto para el grado y materia (201, `units.length === 2`);
  - docente sube guía para su `courseSubjectId` (201) y no puede usar un `courseSubjectId` ajeno (403);
  - sin `rightsConfirmed` → `RIGHTS_NOT_CONFIRMED`; unidad con `startPage > endPage` → `INVALID_UNITS`; archivo PNG en `/library/files` → 415;
  - estudiante ana ve el texto y **no** ve la guía en el listado; `GET` de la guía → 404; `POST …/link` de la guía → 404;
  - representante gina ve el texto; `docente.ec@demo.sge.test` (otra materia) no ve la guía (404);
  - `link` del texto → `GET url` con `Range: bytes=0-3` responde 206 y cuerpo `%PDF`;
  - token alterado → 401 `INVALID_FILE_LINK`;
  - director archiva el texto → desaparece del listado del estudiante.
- [ ] **Step 2:** `npm run build -w @sge/api && npm run test:api` → falla en `07-library.mjs` (404 en `/library/files`).
- [ ] **Step 3:** Implementar módulo, DTO (`class-validator`, `@ArrayMaxSize(60)` en unidades), servicio, visibilidad y enlace firmado.
- [ ] **Step 4:** `npm run build -w @sge/api && npm run test:api` → "Todas las pruebas de API pasaron."
- [ ] **Step 5:** Commit `feat(api): biblioteca con visibilidad por rol y enlace firmado`.

### Task 3: Web de la biblioteca

**Files:**
- Create: `apps/web/src/app/(app)/biblioteca/page.tsx`, `apps/web/src/app/(app)/biblioteca/[resourceId]/page.tsx`, `apps/web/src/components/library/upload-form.tsx`
- Modify: `apps/web/src/components/app-shell.tsx` (NAV: `/biblioteca`, visible con `library:read`), `apps/web/src/lib/i18n.ts`, `apps/web/src/lib/types.ts`

**Interfaces:**
- Consumes: rutas de Task 2; `useApi`, `api` de `lib/api.ts`.
- Produces: rutas web `/biblioteca` y `/biblioteca/[resourceId]?pagina=N`.

- [ ] **Step 1:** Estantería: filtros grado y materia, pestañas "Textos" / "Guías" (la segunda solo si el usuario tiene `library:write` o `library:manage`), tarjetas con título, editorial y número de unidades; estado vacío con botón "Subir libro" para personal.
- [ ] **Step 2:** Formulario de subida (diálogo): archivo PDF con barra de progreso (`XMLHttpRequest.upload.onprogress`), tipo, título, editorial, edición, alcance (director: grado + materia; docente: elige una de sus clases), casilla de derechos obligatoria, tabla de unidades (número, título, pág. inicio, pág. fin) con añadir/quitar.
- [ ] **Step 3:** Lector: pide `POST /library/resources/:id/link`, muestra la lista de unidades a la izquierda (salto a `startPage`) y un `iframe` con `url#page=N`; en pantallas < 768 px muestra "Abrir el libro" (nueva pestaña) en lugar del iframe. Botones Editar/Archivar si `canEdit`.
- [ ] **Step 4:** `npm run typecheck` → sin errores; en el navegador (web 3001, API 3000): director sube un PDF con 2 unidades, el estudiante lo abre en la página 5, la guía no aparece para el estudiante, sin desbordamiento horizontal en 375 px.
- [ ] **Step 5:** Commit `feat(web): biblioteca con estantería, subida y lector`.

---

## Etapa 2 · Tareas en línea

### Task 4: Modelo de preguntas y respuestas

**Files:**
- Modify: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma/migrations/0004_assignment_questions/migration.sql`

**Interfaces:**
- Produces:
  - `enum QuestionKind { TEXT MULTIPLE_CHOICE TRUE_FALSE FILE }`
  - `AssignmentQuestion { id, assignmentId (Cascade), order Int, kind, prompt String, options Json?, correct Json?, points Decimal(6,2), resourceId?, pageFrom Int?, pageTo Int? }` → `@@unique([assignmentId, order])`, `@@map("assignment_questions")`.
  - `SubmissionAnswer { id, submissionId (Cascade), questionId (Cascade), answer Json?, autoPoints Decimal(6,2)?, teacherPoints Decimal(6,2)?, comment String? }` → `@@unique([submissionId, questionId])`, `@@map("submission_answers")`.
  - `SubmissionFile.questionId String? @db.Uuid` (archivo entregado para una pregunta `FILE`).

- [ ] **Step 1:** Modelos y migración; `npx prisma validate` y `npm run db:deploy` → aplicadas.
- [ ] **Step 2:** `npm run build -w @sge/api && npm run test:api` → 04 y 05 siguen pasando.
- [ ] **Step 3:** Commit `feat(api): modelo de preguntas y respuestas de tareas`.

### Task 5: API de tareas con preguntas y autocalificación

**Files:**
- Modify: `apps/api/src/modules/assignments/dto/assignment.dto.ts`, `assignments.service.ts`, `submissions.service.ts`, `student-assignments.service.ts` (serialización)
- Create: `apps/api/src/modules/assignments/questions.ts` (validación y puntuación puras)
- Test: `apps/api/test/api/08-online-tasks.mjs`

**Interfaces:**
- Consumes: modelos de Task 4; `visibleResourceWhere` de Task 2; `GradebookService.engineFor`, `recomputePeriodGrade`, `normalize`.
- Produces:
  - `QuestionDto { kind, prompt (≤ 4000), points (> 0, 2 decimales), options?: string[] (2–6, solo MULTIPLE_CHOICE), correct?: number | boolean, resourceId?, pageFrom?, pageTo? }`; `CreateAssignmentDto.questions?: QuestionDto[]` (`@ArrayMaxSize(50)`), igual en `UpdateAssignmentDto`.
  - `AnswerDto { questionId, text?: string (≤ 20000), choice?: number, value?: boolean, fileIds?: string[] (≤ 5) }`; `SaveSubmissionDto.answers?: AnswerDto[]`.
  - `QuestionScoreDto { questionId, points, comment? }`; `GradeSubmissionDto.questionScores?: QuestionScoreDto[]`.
  - En `questions.ts`: `validateQuestions(questions: QuestionDto[]): void` (lanza 422) y `autoScore(question, answer): number | null` (null para TEXT/FILE).
  - Serialización: `assignment.questions[]` ordenadas; `correct` solo para personal o si la entrega del estudiante está `GRADED`; `submission.answers[]` con `autoPoints`, `teacherPoints`, `comment`, y `files` por pregunta.

Reglas:
- Con `questions`: `rubric` prohibida → 422 `QUESTIONS_WITH_RUBRIC`; `maxScore` = suma de `points` (si viene y no coincide → 422 `INVALID_MAX_SCORE`).
- MULTIPLE_CHOICE: `correct` entero dentro de `options`; TRUE_FALSE: `correct` booleano; TEXT/FILE: sin `options` ni `correct` → si no, 422 `INVALID_QUESTION` con `details.index`.
- `resourceId` debe ser visible para el docente y `pageFrom ≤ pageTo` → 422 `INVALID_RESOURCE_REF`.
- Tras publicar, `questions` en `PATCH` → 409 `QUESTIONS_LOCKED` (el resto de campos sigue editable como hoy).
- Guardar: las respuestas se hacen upsert por pregunta; `fileIds` siguen la regla actual (subidos por el propio estudiante). Entregar sin ninguna respuesta ni archivo → 422 `EMPTY_SUBMISSION` (regla existente, ahora contando respuestas). Una pregunta sin responder vale 0.
- Al entregar (`submit: true`): calcular `autoPoints` de MULTIPLE_CHOICE y TRUE_FALSE. Si la tarea es calificable y **todas** sus preguntas son automáticas: en la misma transacción, `status = 'GRADED'`, `Grade.upsert` con `score = suma`, `gradedById = courseSubject.teacherId`; luego `recomputePeriodGrade`. Si no, queda `SUBMITTED`.
- Calificar una tarea con preguntas: `questionScores` obligatorio para cada pregunta TEXT/FILE (falta → 422 `QUESTION_SCORES_REQUIRED`); puede incluir automáticas para corregirlas. `points > question.points` → 422 `SCORE_OUT_OF_RANGE`. `score` o `rubricScores` en ese caso → 422 `USE_QUESTION_SCORES`. Puntaje final = Σ (`teacherPoints ?? autoPoints ?? 0`).

- [ ] **Step 1: Escribir `08-online-tasks.mjs`** con `setupSchool` (Ecuador) comprobando:
  - crear tarea con 3 preguntas (opción múltiple 4 pts correcta 2, V/F 2 pts correcta `true`, escrita 4 pts) → 201, `maxScore === 10`;
  - validaciones: opción múltiple con 1 opción → `INVALID_QUESTION`; con rúbrica → `QUESTIONS_WITH_RUBRIC`; `maxScore: 12` → `INVALID_MAX_SCORE`; referencia a la guía de otra materia → `INVALID_RESOURCE_REF`;
  - publicar; `PATCH` con `questions` → 409 `QUESTIONS_LOCKED`;
  - ana ve las preguntas **sin** `correct`; guarda borrador con una respuesta y luego entrega las tres → `SUBMITTED`, `autoPoints` 4 y 2;
  - docente califica sin la escrita → `QUESTION_SCORES_REQUIRED`; con `score: 8` → `USE_QUESTION_SCORES`; con escrita 3 → 200, nota 9/10 y `periodGrade` recalculado;
  - ana ve ahora `correct` y su nota 9;
  - segunda tarea solo con preguntas automáticas: beto entrega y queda `GRADED` con su nota en el libro sin intervención del docente;
  - tarea antigua sin preguntas sigue aceptando `textAnswer` como antes.
- [ ] **Step 2:** `npm run build -w @sge/api && npm run test:api` → falla en 08.
- [ ] **Step 3:** Implementar `questions.ts`, DTO, cambios en servicios y serialización.
- [ ] **Step 4:** `npm run build -w @sge/api && npm run test:api` → "Todas las pruebas de API pasaron."
- [ ] **Step 5:** Commit `feat(api): tareas con preguntas y autocalificación`.

### Task 6: Web de tareas en línea

**Files:**
- Create: `apps/web/src/components/tasks/question-editor.tsx`, `apps/web/src/components/tasks/question-answer.tsx`, `apps/web/src/components/tasks/question-grading.tsx`
- Modify: `apps/web/src/app/(app)/tareas-clase/[courseSubjectId]/page.tsx`, `apps/web/src/app/(app)/tareas/page.tsx`, `apps/web/src/lib/types.ts`, `apps/web/src/lib/i18n.ts`

**Interfaces:**
- Consumes: payloads de Task 5; ruta del lector `/biblioteca/[resourceId]?pagina=N` de Task 3.

- [ ] **Step 1:** Editor (docente): lista de preguntas con tipo, enunciado, puntos, opciones con marca de correcta, V/F, referencia opcional a libro + páginas; total de puntos visible; bloqueado tras publicar con aviso.
- [ ] **Step 2:** Respuesta (estudiante): cada pregunta en su tarjeta; enlace "Ver pág. N" al lector; "Guardar borrador" y "Entregar" (confirmación); tras calificación muestra correcta/incorrecta, puntos y comentario.
- [ ] **Step 3:** Corrección (docente): por estudiante, preguntas automáticas ya puntuadas (editables) y campos de puntos + comentario en las escritas/de archivo; total en vivo.
- [ ] **Step 4:** `npm run typecheck`; en el navegador: docente crea y publica tarea con 3 preguntas, estudiante responde y entrega, docente corrige, la nota aparece en Calificaciones; en italiano los textos salen traducidos; 375 px sin desbordamiento.
- [ ] **Step 5:** Commit `feat(web): tareas resueltas en la página`.

### Task 7: Cierre

- [ ] **Step 1:** `npm test && npm run build -w @sge/api && npm run test:api && npm run typecheck` → todo pasa.
- [ ] **Step 2:** Añadir a `npm run db:demo` un libro de ejemplo y una tarea con preguntas para la escuela demo de Ecuador.
- [ ] **Step 3:** Actualizar la guía de usuario (Claude Docs) con las secciones Biblioteca y Tareas en línea.
- [ ] **Step 4:** Commit `docs: biblioteca y tareas en línea en la demo y la guía`.
