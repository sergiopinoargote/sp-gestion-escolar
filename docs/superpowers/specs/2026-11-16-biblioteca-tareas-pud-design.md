# Biblioteca, tareas en línea y planificación (PUD) — diseño

Fecha: 16-11-2026 · Proyecto: SP Gestión Escolar (`apps/api` NestJS + Prisma, `apps/web` Next.js)

## 1. Intención

El dueño del producto quiere que la plataforma no solo registre (asistencia, notas, boletín) sino que sea
el lugar donde se **estudia, se hacen las tareas y se planifica**:

1. Subir los **textos de estudio** para estudiantes y las **guías** para docentes.
2. Que los estudiantes **resuelvan las tareas dentro de la página**.
3. Que los docentes **planifiquen sus clases con sus libros** y obtengan el **PUD** (Plan de Unidad
   Didáctica) listo para entregar a la dirección, alineado al **currículo oficial de cada país**.

Decisión explícita del dueño: **sin inteligencia artificial**. "Automático" significa que el sistema llena
solo todo lo que se puede deducir de datos ya cargados (datos informativos, destrezas sugeridas por la
unidad del libro, criterios e indicadores ligados a cada destreza); el docente redacta lo pedagógico.

## 2. Objetivos, no objetivos y anti-objetivos

**Objetivos**
- Biblioteca por institución con dos tipos de recurso: texto del estudiante y guía del docente.
- Tareas con preguntas (respuesta escrita, opción múltiple, verdadero/falso, adjuntar archivo); las
  objetivas se califican solas; la nota termina en el libro de calificaciones existente.
- Catálogo curricular oficial (Ecuador y luego Italia) con códigos reales.
- PUD (Ecuador) / UdA (Italia) con flujo borrador → enviado → aprobado/devuelto y versión imprimible.

**No objetivos (por ahora)**
- Generación de texto con IA.
- Extracción automática del índice o del texto de los PDF (las unidades se registran a mano al subir).
- Exportación a Word (se imprime/guarda en PDF desde el navegador, como el boletín).
- PCA (plan curricular anual) y PCI (institucional). El PUD queda preparado para enlazarse a un PCA después.
- Almacenamiento en la nube (S3): se sigue usando el disco del servidor, detrás de `FilesService`.

**Anti-objetivos (sería un fracaso aunque funcione)**
- Que un estudiante o representante vea una **guía del docente** o las **respuestas correctas** antes de
  que el docente devuelva la tarea.
- Que el catálogo contenga **códigos de destrezas o indicadores inventados**: todo dato curricular se
  transcribe de documentos oficiales y guarda su fuente.
- Romper las tareas actuales (instrucciones + archivo): deben seguir funcionando igual.
- Que una institución vea libros, tareas o planes de otra.

## 3. Restricciones

- Multi-institución por `institutionId` del token; permisos con `@RequirePermissions` y verificación de
  pertenencia en `AccessService` (`courseForStaff`, `studentFor`, `assertSubjectOwner`, `courseTaughtBy`).
- Interfaz en español e italiano (`lib/i18n.ts`) y estilo «audaz» ya aprobado (`globals.css`, `ui.tsx`).
- Límite de subida actual: 10 MB (`env.maxUploadBytes`), tipos PDF/PNG/JPEG validados por firma.
  Un libro pesa 20–150 MB: la biblioteca necesita un **límite propio** (propuesta: 200 MB, solo PDF) sin
  subir el de las tareas.
- Derechos de autor: los textos del Ministerio de Educación de Ecuador son de distribución gratuita; en
  Italia los libros son de editoriales. La institución declara al subir que tiene derecho a hacerlo
  (casilla obligatoria) y el recurso nunca es público fuera de la institución.
- Pruebas: cada etapa añade un archivo a `apps/api/test` (los existentes 01–06 deben seguir pasando).

## 4. Enfoques considerados

| Enfoque | Qué es | A favor | En contra |
|---|---|---|---|
| A. IA lee las páginas de la unidad | El docente indica páginas; una IA redacta el PUD eligiendo códigos del catálogo | Muy automático | Costo por uso, clave de API, dependencia externa |
| B. Indexado automático del libro | Al subir se extrae texto y unidades | Cómodo para el docente | Falla con PDF escaneados; mucho trabajo |
| **C. Formulario guiado sin IA (elegido)** | Catálogo oficial + unidades del libro ligadas a destrezas; el sistema llena lo deducible | Sin costo de uso, sin terceros, datos verificables | El docente redacta objetivos y actividades |

Elegido **C** por decisión del dueño (no quiere IA). Para acelerar la redacción: copiar un PUD propio o
de un colega de la misma materia como punto de partida.

## 5. Diseño

### 5.1 Biblioteca (etapa 1)

**Modelo (nuevo)**
- `LibraryResource`: `institutionId`, `kind` (`STUDENT_TEXT` | `TEACHER_GUIDE`), `title`, `publisher?`,
  `edition?`, `gradeLevelId?`, `subjectId?`, `courseSubjectId?` (si lo sube un docente para su clase),
  `fileId` → `FileAsset`, `pageCount?`, `uploadedById`, `rightsConfirmed` (bool), `isActive`, fechas.
- `LibraryUnit`: `resourceId`, `number`, `title`, `startPage`, `endPage`.
- `LibraryUnitSkill`: `unitId`, `skillId` → catálogo (se llena en la etapa 3; la tabla puede nacer ahí).

**Quién sube y quién ve**
- Dirección (`library:manage`): sube para toda la institución por grado + materia; edita y archiva cualquiera.
- Docente (`library:write`): sube para sus propias clases (`courseSubjectId` suyo); edita solo lo suyo.
- Texto del estudiante: lo ven estudiantes matriculados en un curso de ese grado (o de esa clase, si
  tiene `courseSubjectId`) y sus representantes.
- Guía del docente: solo dirección y docentes que dictan esa materia en ese grado.
- El archivo se sirve solo si el usuario puede ver el recurso (el endpoint de archivos actual valida por
  dueño; la biblioteca necesita su propio endpoint de lectura con esa regla).

**Pantallas**
- `/biblioteca`: estantería filtrable por grado y materia; dos pestañas (Textos / Guías, la segunda solo
  para personal). Cada libro abre un lector.
- Lector: PDF dentro de la página con salto a página (`?pagina=64`). Puede usar el visor nativo del
  navegador (`#page=64`) o pdf.js; lo decide el constructor según compatibilidad móvil (Safari iOS no
  respeta `#page` en iframes: si se usa visor nativo, en móvil se abre en pestaña nueva).
- Subida: formulario con datos del libro, casilla de derechos, y tabla editable de unidades
  (número, título, página inicio, página fin).

### 5.2 Tareas en línea (etapa 2)

**Modelo (ampliación)**
- `AssignmentQuestion`: `assignmentId`, `order`, `kind` (`TEXT` | `MULTIPLE_CHOICE` | `TRUE_FALSE` |
  `FILE`), `prompt`, `options` (JSON, solo opción múltiple), `correct` (JSON; nunca se envía al
  estudiante antes de la devolución), `points`, `resourceId?`, `pageFrom?`, `pageTo?` (referencia a la biblioteca).
- `SubmissionAnswer`: `submissionId`, `questionId`, `answer` (JSON), `autoPoints?`, `teacherPoints?`,
  `comment?`. Las respuestas de tipo `FILE` usan `SubmissionFile` existente, ligado a la pregunta.
- Una tarea **sin preguntas** sigue exactamente como hoy.

**Reglas**
- El estudiante guarda borrador y entrega (estado `DRAFT` → `SUBMITTED` existente).
- Al entregar, se calculan `autoPoints` de opción múltiple y verdadero/falso.
- Si la tarea solo tiene preguntas automáticas, la nota se registra al entregar (en `Grade`, vía el
  `GradeItem` de la tarea, normalizada a `maxScore`) y la tarea queda revisada; el docente aún puede
  ajustarla. Si tiene preguntas escritas o de archivo, queda pendiente hasta que el docente puntúe esas.
- Puntaje total = suma de puntos; el `maxScore` de la tarea es la suma de `points`.
- Periodo cerrado bloquea entregas y calificación (regla existente).
- Las respuestas correctas y comentarios se muestran al estudiante cuando la tarea está devuelta.

**Pantallas**
- Docente: editor de preguntas en `tareas-clase/[courseSubjectId]` (añadir, ordenar, puntos, elegir
  páginas del libro). Vista de corrección pregunta por pregunta.
- Estudiante: la tarea se responde en la propia página `/tareas`, con enlace "ver pág. 64" que abre el lector.

### 5.3 Catálogo curricular (etapa 3)

Datos **globales** (no por institución), cargados por la plataforma y solo de lectura para las escuelas.

**Modelo**
- `CurriculumFramework`: `countryCode`, `name`, `version`, `sourceUrl`, `sourceNote`.
- `CurriculumArea`: `frameworkId`, `code` (ej. `M`, `LL`, `CN`, `CS`), `name`.
- `CurriculumSkill`: `frameworkId`, `areaId`, `code` (ej. `M.4.1.1`), `text`, `levelKey` (subnivel o
  tramo, ej. `EGB_SUPERIOR`), `criterionId`, `isEssential?` (imprescindible/deseable si la fuente lo marca).
- `CurriculumCriterion`: `code` (ej. `CE.M.4.1`), `text`.
- `CurriculumIndicator`: `code` (ej. `I.M.4.1.1.`), `text`, `criterionId`, relación N:M con destrezas.
- En `Subject`: `curriculumAreaCode?` para enlazar la materia de la escuela con el área oficial.
- En `GradeLevel` se deduce el `levelKey` desde `levelCode` + `yearNumber` (ej. 8.º–10.º EGB → `EGB_SUPERIOR`),
  con una tabla de equivalencias en el perfil de país (`CountryConfig.config`).

**Carga**: archivos de datos versionados en `apps/api/prisma/curriculum/<país>/*.json` transcritos de los
documentos oficiales, con un comando `npm run db:curriculum` idempotente. Además, importación CSV para
el administrador de la plataforma (para completar áreas o actualizar versiones).

**Versión del currículo de Ecuador (investigado el 16-11-2026, sin poder abrir educacion.gob.ec, que no
responde desde esta red):** el Acuerdo MINEDUC-MINEDUC-2023-00086-A creó el *Marco Curricular Competencial
de Aprendizajes* con implementación progresiva; fuentes secundarias indican que en 2026-2027 la mayoría del
país usa el **Currículo Priorizado con énfasis en competencias (2025)**, que conserva los códigos de destrezas
del currículo 2016 más las *inserciones curriculares*, mientras el nuevo **Currículo Nacional por
Competencias** se pilota en la Zona 6 (agosto 2026 – junio 2027). Por eso el modelo guarda `version` por
marco: se carga primero el Priorizado 2025 y el nuevo currículo se añade como otro marco cuando haya
documentos oficiales. Cada institución elige su marco en Configuración. **Los datos se transcriben solo de
los PDF oficiales**; sin ellos no se carga nada.

**Actualización (dueño, 16-11-2026): la escuela está en la Zona 6**, donde se pilota el nuevo currículo
por competencias. Consecuencias: (1) el marco prioritario a cargar es el del piloto, si la escuela participa;
(2) su estructura y códigos pueden no seguir el patrón `M.4.1.1 / CE / I.` del 2016, así que el modelo
curricular de la etapa 3 se cierra **después** de tener los documentos oficiales del piloto (y su formato
de planificación microcurricular, que puede reemplazar al PUD general). Las etapas 1 y 2 no dependen de esto.

Ecuador se organiza por **subnivel**, no por grado: el catálogo filtra por subnivel y el docente elige
qué destrezas trabaja en su grado.

### 5.4 PUD / UdA (etapa 3)

**Modelo**
- `LessonPlan`: `institutionId`, `courseSubjectId`, `periodId`, `teacherId`, `format` (`EC_PUD` |
  `IT_UDA`), `unitNumber`, `title`, `libraryUnitId?`, `startDate`, `endDate`, `sessions` (número de
  periodos), `objectives`, `activities` (JSON: `experiencia`, `reflexion`, `conceptualizacion`,
  `aplicacion` para EC; fases para IT), `resources`, `evaluationTechniques`, `evaluationInstruments`,
  `adaptations` (texto: estudiantes con NEE y adaptaciones), `status` (`DRAFT` | `SUBMITTED` |
  `RETURNED` | `APPROVED`), `reviewerId?`, `reviewComment?`, `submittedAt?`, `approvedAt?`, fechas.
- `LessonPlanSkill`: `planId`, `skillId`. Criterios e indicadores **se derivan** de las destrezas
  elegidas (no se copian), salvo que el docente desmarque indicadores (`LessonPlanIndicator` opcional).

**Flujo**
1. Docente: "Nuevo PUD" → elige clase y periodo → datos informativos llenados solos (institución,
   docente, área, asignatura, grado, paralelo, año lectivo).
2. Elige libro y unidad → título, páginas y destrezas ligadas a la unidad aparecen marcadas.
3. Ajusta destrezas desde el catálogo (buscador por código o texto, filtrado por área y subnivel).
4. Criterios e indicadores se muestran solos. Redacta objetivos, actividades ERCA, recursos, técnicas,
   instrumentos y adaptaciones. Puede "copiar de" un PUD anterior suyo o de un colega de la misma materia.
5. Envía a dirección. Dirección ve la bandeja de PUD enviados, aprueba o devuelve con comentario.
   Un PUD aprobado queda bloqueado; editarlo crea una nueva versión en borrador.
6. Vista imprimible con el formato general del Ministerio y firmas (elaborado / revisado / aprobado).

**Italia (UdA)**: mismo modelo con etiquetas propias (titolo, competenze, traguardi, obiettivi di
apprendimento, contenuti, fasi/attività, metodologia, strumenti, valutazione, tempi).

**Permisos nuevos**: `library:read`, `library:write`, `library:manage`, `planning:write` (docente),
`planning:review` (dirección).

## 6. Orden de entrega

1. **Biblioteca** (modelo, subida con límite propio, permisos, estantería, lector, unidades).
2. **Tareas en línea** (preguntas, respuestas, autocalificación, corrección, vista del estudiante).
3. **Catálogo curricular + PUD** (datos de Ecuador primero, luego Italia; PUD, revisión, impresión).

Cada etapa es utilizable sola, con migración propia, pruebas de API y textos es/it.

## 7. Decisiones tomadas por el diseñador (revisables)

- El enlace unidad ↔ destrezas lo registra quien sube el libro (dirección o docente), una vez por libro.
- Las actividades ERCA se redactan **por unidad** (un bloque), no por destreza.
- Opción múltiple: una sola respuesta correcta.
- Firmas del PUD: "Elaborado" = docente; "Revisado" y "Aprobado" = dirección (hoy solo existe ese rol;
  si luego hay coordinador o vicerrector, se añade como revisor).
- Italia (UdA) va en la misma etapa 3, después de Ecuador.

## 8. Lo que queda al constructor

- Visor PDF (nativo o pdf.js) y cómo se sirve el archivo (streaming con `Range`).
- Diseño exacto de pantallas dentro del estilo aprobado.
- Si `LibraryUnitSkill` y las tablas curriculares se crean en la etapa 1 o en la 3.
- Estructura interna de los JSON curriculares, mientras guarde fuente y códigos oficiales.
