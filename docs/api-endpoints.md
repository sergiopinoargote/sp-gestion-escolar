# API REST — Endpoints principales

Base: `/api/v1` · JSON · fechas en ISO 8601 (`2026-09-14`, `2026-09-14T13:00:00Z`).

## Convenciones

- **Autenticación:** `Authorization: Bearer <accessToken>` (JWT de 15 min). El refresh token viaja en cookie `httpOnly` y se rota en cada uso.
- **Tenant:** la institución sale del token (`institutionId`), nunca del cuerpo ni de la URL. Todo se filtra por ella.
- **Autorización:** cada ruta declara permisos (`grades:write`). Además se comprueba la pertenencia: un docente solo opera sobre sus `courseSubjects`; un estudiante sobre sí mismo; un representante sobre los estudiantes vinculados en `GuardianStudent`.
- **Listados:** `?page=1&pageSize=25&sort=lastName&q=texto` → `{ "data": [...], "meta": { "page": 1, "pageSize": 25, "total": 312 } }`.
- **Errores:**

```json
{
  "statusCode": 422,
  "code": "PERIOD_CLOSED",
  "message": "El periodo está cerrado; las notas no se pueden modificar.",
  "details": [{ "field": "periodId", "issue": "closed" }]
}
```

Abreviaturas de rol: **DIR** director, **DOC** docente, **EST** estudiante, **REP** representante.

---

## 1. Autenticación

| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| POST | `/auth/login` | público | Inicia sesión |
| POST | `/auth/refresh` | cookie | Renueva el access token |
| POST | `/auth/logout` | cualquiera | Revoca el refresh token |
| GET | `/auth/me` | cualquiera | Usuario, roles, permisos y perfil de país |

`POST /auth/login`

```json
{ "email": "docente@colegio.edu.ec", "password": "••••••••" }
```

```json
{
  "accessToken": "eyJhbGciOi...",
  "expiresIn": 900,
  "user": {
    "id": "3f6c…",
    "firstName": "María",
    "lastName": "Andrade",
    "roles": ["TEACHER"],
    "permissions": ["attendance:write", "assignments:write", "grades:write"],
    "institution": { "id": "a91b…", "name": "U.E. Los Andes", "countryCode": "EC", "locale": "es-EC" }
  }
}
```

`GET /auth/me` devuelve además el bloque de país que el frontend necesita para etiquetas y escala:

```json
{
  "country": {
    "countryCode": "EC",
    "labels": { "course": "Curso", "section": "Paralelo", "guardian": "Representante" },
    "attendanceMode": "DAILY",
    "grading": { "scale": { "min": 0, "max": 10, "passing": 7, "decimals": 2 }, "qualitativeBands": ["…"] }
  }
}
```

---

## 2. Configuración institucional (DIR)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/country-configs` | Perfiles de país disponibles con sus esquemas de periodos y niveles |
| POST | `/institutions` | Alta de institución con su director (SUPER_ADMIN u onboarding) |
| GET · PATCH | `/institution` | Datos y ajustes de la institución actual |
| GET · POST | `/academic-years` | Años lectivos |
| PATCH | `/academic-years/:id` | Editar o marcar como actual |
| POST | `/academic-periods/:id/close` | Cierra el periodo: congela promedios y bloquea notas |

`POST /institutions`

```json
{
  "name": "Istituto Comprensivo Galileo",
  "countryCode": "IT",
  "officialCode": "RMIC8XX00A",
  "city": "Roma",
  "director": { "firstName": "Luca", "lastName": "Bianchi", "email": "dirigente@galileo.edu.it" }
}
```

`POST /academic-years` — el servidor genera los periodos a partir del esquema; las fechas son editables.

```json
{
  "name": "2026-2027",
  "periodScheme": "QUADRIMESTRI",
  "startDate": "2026-09-14",
  "endDate": "2027-06-10",
  "periods": [
    { "order": 1, "startDate": "2026-09-14", "endDate": "2027-01-31" },
    { "order": 2, "startDate": "2027-02-01", "endDate": "2027-06-10" }
  ]
}
```

```json
{
  "id": "c2d1…",
  "name": "2026-2027",
  "periodScheme": "QUADRIMESTRI",
  "isCurrent": true,
  "periods": [
    { "id": "p1…", "order": 1, "name": "Primo Quadrimestre", "isClosed": false },
    { "id": "p2…", "order": 2, "name": "Secondo Quadrimestre", "isClosed": false }
  ],
  "gradeCategories": [
    { "id": "gc1…", "code": "SCRITTO", "name": "Scritto", "kind": "FORMATIVE" },
    { "id": "gc2…", "code": "ORALE", "name": "Orale", "kind": "FORMATIVE" },
    { "id": "gc3…", "code": "PRATICO", "name": "Pratico", "kind": "FORMATIVE" }
  ]
}
```

---

## 3. Usuarios (DIR)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/users?role=STUDENT&q=` | Listado filtrable |
| POST | `/users` | Crea docente, estudiante o representante |
| GET · PATCH · DELETE | `/users/:id` | Detalle, edición, baja lógica |
| POST | `/users/import` | Carga masiva por CSV |
| PUT | `/students/:studentId/guardians` | Vincula representantes |

`POST /users` (estudiante con representante en una sola llamada)

```json
{
  "role": "STUDENT",
  "firstName": "Daniela",
  "lastName": "Cedeño",
  "email": "daniela.cedeno@colegio.edu.ec",
  "nationalId": "1712345678",
  "student": { "birthDate": "2013-04-22", "studentCode": "2026-0412" },
  "guardians": [
    {
      "firstName": "Rosa",
      "lastName": "Vera",
      "email": "rosa.vera@gmail.com",
      "relationship": "madre",
      "isPrimary": true,
      "canJustify": true
    }
  ]
}
```

Respuesta `201`: el usuario creado con `status: "INVITED"`; cada cuenta recibe un correo para definir su contraseña.

---

## 4. Gestión académica (DIR)

| Método | Ruta | Descripción |
|---|---|---|
| GET · POST | `/grade-levels` | Grados (se pueden sembrar desde el perfil de país) |
| GET · POST | `/subjects` | Materias |
| GET · POST | `/courses` | Cursos: grado + paralelo/sección |
| PUT | `/courses/:courseId/subjects` | Carga horaria: materia, docente y horas |
| PUT | `/course-subjects/:id/schedule` | Horario semanal |
| POST | `/courses/:courseId/enrollments` | Matricula estudiantes |
| GET | `/courses/:courseId/students` | Nómina del curso |

`POST /courses`

```json
{ "academicYearId": "c2d1…", "gradeLevelId": "gl8…", "section": "A", "tutorId": "3f6c…", "capacity": 35 }
```

`PUT /courses/:courseId/subjects`

```json
{
  "items": [
    { "subjectId": "s-mat…", "teacherId": "3f6c…", "weeklyHours": 6 },
    { "subjectId": "s-len…", "teacherId": "8a2e…", "weeklyHours": 5 }
  ]
}
```

`POST /courses/:courseId/enrollments`

```json
{ "studentIds": ["st01…", "st02…", "st03…"] }
```

---

## 5. Asistencia y registro electrónico

| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| POST | `/course-subjects/:id/lesson-sessions` | DOC | Firma la hora de clase (obligatorio en modo `PER_LESSON`) |
| GET | `/courses/:courseId/attendance?date=` | DOC · DIR | Hoja de asistencia del día |
| PUT | `/attendance/bulk` | DOC | Registra o corrige la asistencia de un grupo |
| GET | `/students/:studentId/attendance?from=&to=` | DOC · DIR · EST · REP | Detalle y resumen |
| POST | `/students/:studentId/justifications` | EST · REP | Envía un justificativo |
| GET | `/justifications?status=PENDING` | DOC · DIR | Bandeja de revisión |
| PATCH | `/justifications/:id/review` | DOC · DIR | Aprueba o rechaza |

`POST /course-subjects/:id/lesson-sessions`

```json
{ "date": "2026-10-05", "hourIndex": 2, "topic": "Equazioni di primo grado", "homeworkNote": "Esercizi 4–9 pag. 112" }
```

`PUT /attendance/bulk` — `lessonSessionId` se omite en modo diario (Ecuador). Los no listados quedan como `PRESENT`.

```json
{
  "courseId": "co8a…",
  "date": "2026-10-05",
  "lessonSessionId": "ls77…",
  "records": [
    { "enrollmentId": "en01…", "status": "ABSENT" },
    { "enrollmentId": "en02…", "status": "LATE", "minutesLate": 10, "note": "Llegó tras el timbre" }
  ]
}
```

```json
{ "saved": 32, "summary": { "PRESENT": 30, "ABSENT": 1, "LATE": 1, "EARLY_EXIT": 0, "JUSTIFIED": 0 } }
```

`POST /students/:studentId/justifications` — el archivo se sube antes con `POST /files`.

```json
{
  "fromDate": "2026-10-05",
  "toDate": "2026-10-06",
  "reason": "Cita médica y reposo indicado",
  "attachmentId": "f19c…"
}
```

`PATCH /justifications/:id/review` — al aprobar, las ausencias del rango pasan a `JUSTIFIED`.

```json
{ "status": "APPROVED", "reviewNote": "Certificado válido" }
```

```json
{ "id": "j55…", "status": "APPROVED", "reviewedAt": "2026-10-07T14:02:11Z", "attendanceUpdated": 2 }
```

---

## 6. Tareas y entregas

| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| POST | `/files` | cualquiera | Sube un archivo (`multipart/form-data`) y devuelve su `id` |
| GET | `/files/:id/download` | con acceso | URL firmada de descarga (5 min) |
| GET · POST | `/course-subjects/:id/assignments` | DOC | Lista o crea tareas |
| PATCH · DELETE | `/assignments/:id` | DOC | Edita o elimina (solo borradores) |
| POST | `/assignments/:id/publish` | DOC | Publica; si es calificada, crea su columna en el gradebook |
| GET | `/students/:studentId/assignments?status=pending` | EST · REP | Tareas del estudiante |
| GET | `/assignments/:id` | DOC · EST · REP | Consigna, material y, para el estudiante, su entrega |
| PUT | `/assignments/:id/submission` | EST | Guarda o envía la entrega propia |
| GET | `/assignments/:id/submissions` | DOC | Entregas del curso |
| PATCH | `/submissions/:id/grade` | DOC | Califica con retroalimentación |

`POST /course-subjects/:id/assignments`

```json
{
  "periodId": "p1…",
  "categoryId": "gc-insumos…",
  "title": "Proyecto: maqueta del sistema solar",
  "instructions": "En grupos de tres, construyan una maqueta a escala y expliquen…",
  "type": "PROJECT",
  "maxScore": 20,
  "dueAt": "2026-10-20T23:59:00-05:00",
  "allowLate": false,
  "rubric": [
    { "criterion": "Precisión científica", "maxPoints": 8 },
    { "criterion": "Presentación oral", "maxPoints": 6 },
    { "criterion": "Creatividad", "maxPoints": 6 }
  ],
  "attachments": [
    { "title": "Guía del proyecto", "fileId": "f02a…" },
    { "title": "Video de referencia", "url": "https://example.org/sistema-solar" }
  ]
}
```

`PUT /assignments/:id/submission` — con `submit: false` queda en borrador. Tras `dueAt` responde `422 DEADLINE_PASSED`, salvo que la tarea permita entregas tardías.

```json
{ "textAnswer": "Adjunto el informe y las fotos de la maqueta.", "fileIds": ["f31b…", "f31c…"], "submit": true }
```

```json
{ "id": "sb90…", "status": "SUBMITTED", "submittedAt": "2026-10-19T21:14:03Z", "isLate": false }
```

`PATCH /submissions/:id/grade` — escribe la nota en `Grade` y recalcula el promedio del periodo.

```json
{
  "score": 17,
  "feedback": "Muy buena exposición. Revisar la escala de las órbitas.",
  "rubricScores": [
    { "criterion": "Precisión científica", "points": 6 },
    { "criterion": "Presentación oral", "points": 6 },
    { "criterion": "Creatividad", "points": 5 }
  ]
}
```

```json
{
  "submission": { "id": "sb90…", "status": "GRADED" },
  "grade": { "score": 17, "maxScore": 20, "normalized": 8.5 },
  "periodGrade": { "average": 8.12, "qualitativeCode": "AAR", "isPartial": true }
}
```

---

## 7. Libro de calificaciones

| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| GET | `/course-subjects/:id/gradebook?periodId=` | DOC · DIR | Matriz estudiantes × columnas con promedios |
| POST | `/course-subjects/:id/grade-items` | DOC | Columna manual (lección oral, examen en papel) |
| PUT | `/grade-items/:id/grades` | DOC | Carga masiva de notas de una columna |
| PATCH | `/period-grades/:id/override` | DOC · DIR | Nota propuesta distinta del cálculo, con motivo |
| PUT | `/final-grades/:id/supplementary` | DOC | Registra el examen de recuperación |
| GET | `/students/:studentId/report?academicYearId=` | EST · REP · DOC · DIR | Boletín en tiempo real |

`PUT /grade-items/:id/grades`

```json
{
  "grades": [
    { "enrollmentId": "en01…", "score": 8.5 },
    { "enrollmentId": "en02…", "score": 6, "comment": "Debe reforzar fracciones" },
    { "enrollmentId": "en03…", "isExempt": true }
  ]
}
```

`GET /course-subjects/:id/gradebook?periodId=p1…`

```json
{
  "courseSubject": { "id": "cs44…", "subject": "Matemática", "course": "8vo EGB A" },
  "period": { "id": "p1…", "name": "Primer Trimestre", "isClosed": false },
  "columns": [
    { "id": "gi1…", "title": "Lección 1", "categoryCode": "INSUMOS", "maxScore": 10 },
    { "id": "gi2…", "title": "Proyecto sistema solar", "categoryCode": "INSUMOS", "maxScore": 20 },
    { "id": "gi3…", "title": "Evaluación trimestral", "categoryCode": "SUMATIVA", "maxScore": 10 }
  ],
  "rows": [
    {
      "enrollmentId": "en01…",
      "student": "Cedeño Vera, Daniela",
      "scores": { "gi1…": 8, "gi2…": 17, "gi3…": 6 },
      "result": {
        "average": 7.57,
        "qualitativeCode": "AAR",
        "passed": true,
        "isPartial": false,
        "breakdown": [
          { "categoryCode": "INSUMOS", "average": 8.25, "weight": 0.7 },
          { "categoryCode": "SUMATIVA", "average": 6, "weight": 0.3 }
        ]
      }
    }
  ]
}
```

`GET /students/:studentId/report?academicYearId=c2d1…`

```json
{
  "student": { "id": "st01…", "name": "Daniela Cedeño Vera", "course": "8vo EGB A" },
  "scale": { "min": 0, "max": 10, "passing": 7 },
  "subjects": [
    {
      "subject": "Matemática",
      "teacher": "María Andrade",
      "periods": [
        { "name": "Primer Trimestre", "average": 7.57, "qualitativeCode": "AAR", "locked": true },
        { "name": "Segundo Trimestre", "average": 6.9, "qualitativeCode": "PAAR", "locked": false },
        { "name": "Tercer Trimestre", "average": null, "qualitativeCode": null, "locked": false }
      ],
      "final": { "average": null, "status": "IN_PROGRESS" }
    }
  ],
  "conduct": [{ "period": "Primer Trimestre", "qualitativeCode": "B", "score": null }],
  "attendance": { "absences": 3, "justified": 2, "late": 1, "rate": 0.965 },
  "overall": { "average": 7.23, "status": "IN_PROGRESS" }
}
```

---

## 8. Conducta e incidencias

| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| PUT | `/courses/:courseId/conduct-grades` | DOC (tutor) · DIR | Conducta del periodo |
| POST | `/students/:studentId/incidents` | DOC | Reporta una incidencia |
| GET | `/students/:studentId/incidents` | DOC · DIR · EST · REP | Historial |

`PUT /courses/:courseId/conduct-grades` — `score` numérico en Italia, `qualitativeCode` en Ecuador; el servidor valida cuál corresponde.

```json
{
  "periodId": "p1…",
  "items": [
    { "enrollmentId": "en01…", "score": 9, "comment": "Partecipazione costante" },
    { "enrollmentId": "en02…", "score": 6 }
  ]
}
```

`POST /students/:studentId/incidents`

```json
{
  "courseSubjectId": "cs44…",
  "occurredAt": "2026-10-08T10:15:00-05:00",
  "severity": "MINOR",
  "description": "Uso del celular durante la evaluación.",
  "actionTaken": "Llamado de atención y aviso al representante.",
  "notifyGuardian": true
}
```

---

## 9. Boletines y analítica (DIR)

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/report-cards/generate` | Genera boletines o actas en PDF (trabajo en segundo plano) |
| GET | `/jobs/:jobId` | Estado del trabajo |
| GET | `/report-cards?courseId=&periodId=` | Boletines generados |
| GET | `/analytics/overview?academicYearId=` | Tablero del director |
| GET | `/analytics/alerts?type=LOW_PERFORMANCE` | Estudiantes en riesgo |

`POST /report-cards/generate` — `periodId: null` genera el documento de fin de año. La plantilla la decide el país.

```json
{ "courseId": "co8a…", "periodId": "p1…", "studentIds": null }
```

```json
{ "jobId": "job-7c1…", "status": "QUEUED", "total": 32, "templateKey": "ec-boletin-v1" }
```

`GET /analytics/overview?academicYearId=c2d1…`

```json
{
  "attendanceRate": 0.943,
  "overallAverage": 7.86,
  "passRate": 0.89,
  "courses": [
    { "courseId": "co8a…", "name": "8vo EGB A", "students": 32, "average": 7.61, "attendanceRate": 0.951, "atRisk": 4 }
  ],
  "alerts": [
    {
      "type": "DROPOUT_RISK",
      "studentId": "st17…",
      "student": "Mora Ruiz, Kevin",
      "course": "9no EGB B",
      "detail": "8 ausencias sin justificar en los últimos 30 días"
    },
    {
      "type": "LOW_PERFORMANCE",
      "studentId": "st01…",
      "student": "Cedeño Vera, Daniela",
      "course": "8vo EGB A",
      "detail": "3 materias bajo 7,00 en el periodo actual"
    }
  ]
}
```

---

## 10. Panel personal

| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| GET | `/me/dashboard` | DOC · EST · REP | Resumen según rol |
| GET | `/me/students` | REP | Estudiantes vinculados |
| GET | `/students/:studentId/schedule` | EST · REP | Horario semanal |

`GET /me/dashboard` (estudiante; el representante añade `?studentId=`)

```json
{
  "today": [
    { "hourIndex": 1, "startTime": "07:30", "endTime": "08:15", "subject": "Matemática", "teacher": "María Andrade", "room": "Aula 12" }
  ],
  "pendingAssignments": [
    { "id": "as12…", "title": "Proyecto: maqueta del sistema solar", "subject": "Ciencias Naturales", "dueAt": "2026-10-20T23:59:00-05:00", "dueInHours": 52, "status": "DRAFT" }
  ],
  "recentGrades": [
    { "subject": "Matemática", "title": "Lección 1", "score": 8, "maxScore": 10, "gradedAt": "2026-10-02T15:40:00Z" }
  ],
  "attendance": { "absences": 3, "justified": 2, "late": 1, "pendingJustifications": 1 },
  "currentPeriod": { "name": "Primer Trimestre", "average": 7.23, "endsOn": "2026-12-11" }
}
```
