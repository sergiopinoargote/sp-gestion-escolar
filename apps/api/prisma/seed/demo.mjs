// Datos de demostración para la base de desarrollo: una escuela en Ecuador y
// otra en Italia con cursos, estudiantes, asistencia, notas y tareas.
// Requiere la API en marcha y el seed base aplicado.   npm run db:demo
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const envFile = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const BASE = process.env.API_URL ?? `http://localhost:${process.env.PORT ?? 3000}/api/v1`;
const PASSWORD = process.env.SEED_PASSWORD;
const YEAR = '2026-2027';

async function call(token, method, path, body) {
  const response = await fetch(BASE + path, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) throw new Error(`${method} ${path} → ${response.status} ${JSON.stringify(data)}`);
  return data;
}
const login = async (email) => (await call(null, 'POST', '/auth/login', { email, password: PASSWORD })).accessToken;

async function user(token, body) {
  return call(token, 'POST', '/users', { password: PASSWORD, ...body });
}

async function school({ directorEmail, scheme, start, end, gradeFilter, section, subjects, teachers, students, guardian }) {
  const director = await login(directorEmail);
  const years = await call(director, 'GET', '/academic-years');
  if (years.some((y) => y.name === YEAR)) {
    console.log(`  ${directorEmail}: el año ${YEAR} ya existe; no se cargan datos de nuevo.`);
    return null;
  }
  const year = await call(director, 'POST', '/academic-years', { name: YEAR, periodScheme: scheme, startDate: start, endDate: end, isCurrent: true });
  await call(director, 'POST', '/grade-levels/generate', {});
  const grade = (await call(director, 'GET', '/grade-levels')).find(gradeFilter);

  const teacherIds = {};
  for (const t of teachers) {
    const existing = (await call(director, 'GET', `/users?q=${encodeURIComponent(t.email)}`)).data[0];
    teacherIds[t.email] = existing?.id ?? (await user(director, { role: 'TEACHER', ...t })).id;
  }
  const subjectRows = [];
  for (const s of subjects) subjectRows.push({ ...s, id: (await call(director, 'POST', '/subjects', { code: s.code, name: s.name })).id });

  const course = await call(director, 'POST', '/courses', {
    academicYearId: year.id, gradeLevelId: grade.id, section, tutorId: teacherIds[teachers[0].email], capacity: 30,
  });
  const withSubjects = await call(director, 'PUT', `/courses/${course.id}/subjects`, {
    items: subjectRows.map((s) => ({ subjectId: s.id, teacherId: teacherIds[s.teacher], weeklyHours: s.hours })),
  });

  // El representante se crea antes con contraseña; al vincularlo se reutiliza su cuenta.
  await user(director, { role: 'GUARDIAN', email: guardian.email, firstName: guardian.firstName, lastName: guardian.lastName });
  const studentRows = [];
  for (const [index, s] of students.entries()) {
    const body = { role: 'STUDENT', email: s.email, firstName: s.firstName, lastName: s.lastName };
    if (index < 2) body.guardians = [{ ...guardian, isPrimary: true }];
    studentRows.push(await user(director, body));
  }
  await call(director, 'POST', `/courses/${course.id}/enrollments`, { studentIds: studentRows.map((s) => s.student.studentId) });
  const roster = await call(director, 'GET', `/courses/${course.id}/students`);
  return { director, year, course, subjects: withSubjects.subjects, roster, teacherIds };
}

async function grades(teacher, courseSubjectId, period, categoryId, title, roster, scores, maxScore = 10) {
  const item = await call(teacher, 'POST', `/course-subjects/${courseSubjectId}/grade-items`, {
    periodId: period.id, categoryId, title, maxScore, date: period.startDate,
  });
  await call(teacher, 'PUT', `/grade-items/${item.id}/grades`, {
    grades: roster.map((r, i) => ({ enrollmentId: r.enrollmentId, score: scores[i % scores.length] })),
  });
}

if (!PASSWORD) throw new Error('Define SEED_PASSWORD en apps/api/.env');
console.log(`Cargando datos de demostración en ${BASE}`);

// ------------------------------------------------------------------ ECUADOR
const ec = await school({
  directorEmail: 'director.ec@demo.sge.test',
  scheme: 'TRIMESTRES', start: '2026-09-01', end: '2027-06-30', section: 'A',
  gradeFilter: (g) => g.levelCode === 'EGB' && g.yearNumber === 8,
  teachers: [
    { email: 'docente.ec@demo.sge.test', firstName: 'María', lastName: 'Andrade' },
    { email: 'jorge.cevallos@demo.sge.test', firstName: 'Jorge', lastName: 'Cevallos' },
  ],
  subjects: [
    { code: 'MAT', name: 'Matemática', teacher: 'docente.ec@demo.sge.test', hours: 6 },
    { code: 'LEN', name: 'Lengua y Literatura', teacher: 'docente.ec@demo.sge.test', hours: 5 },
    { code: 'CN', name: 'Ciencias Naturales', teacher: 'jorge.cevallos@demo.sge.test', hours: 4 },
    { code: 'EES', name: 'Estudios Sociales', teacher: 'jorge.cevallos@demo.sge.test', hours: 4 },
  ],
  students: [
    { email: 'estudiante.ec@demo.sge.test', firstName: 'Daniela', lastName: 'Cedeño' },
    { email: 'mateo.cedeno@demo.sge.test', firstName: 'Mateo', lastName: 'Cedeño' },
    { email: 'valentina.ortiz@demo.sge.test', firstName: 'Valentina', lastName: 'Ortiz' },
    { email: 'samuel.pazmino@demo.sge.test', firstName: 'Samuel', lastName: 'Pazmiño' },
    { email: 'camila.rios@demo.sge.test', firstName: 'Camila', lastName: 'Ríos' },
    { email: 'kevin.mora@demo.sge.test', firstName: 'Kevin', lastName: 'Mora' },
  ],
  guardian: { email: 'representante.ec@demo.sge.test', firstName: 'Rosa', lastName: 'Vera', relationship: 'madre' },
});

if (ec) {
  const maria = await login('docente.ec@demo.sge.test');
  const jorge = await login('jorge.cevallos@demo.sge.test');
  const [t1] = ec.year.periods;
  const cat = (code) => ec.year.gradeCategories.find((c) => c.code === code).id;
  const subject = (name) => ec.subjects.find((s) => s.subject.name === name).courseSubjectId;
  const roster = ec.roster; // orden alfabético por apellido
  const byName = (first) => roster.find((r) => r.firstName === first).enrollmentId;

  await grades(maria, subject('Matemática'), t1, cat('INSUMOS'), 'Lección 1: fracciones', roster, [8, 9, 6, 7.5, 10, 5]);
  await grades(maria, subject('Matemática'), t1, cat('INSUMOS'), 'Proyecto: presupuesto familiar', roster, [17, 18, 12, 15, 20, 11], 20);
  await grades(maria, subject('Matemática'), t1, cat('SUMATIVA'), 'Evaluación del trimestre', roster, [7, 8.5, 5.5, 7, 9.5, 4]);
  await grades(maria, subject('Lengua y Literatura'), t1, cat('INSUMOS'), 'Lectura comentada', roster, [9, 7, 8, 6.5, 9, 7]);
  await grades(jorge, subject('Ciencias Naturales'), t1, cat('INSUMOS'), 'Informe de laboratorio', roster, [8.5, 6, 9, 7, 8, 6.5]);
  await grades(jorge, subject('Estudios Sociales'), t1, cat('INSUMOS'), 'Mapa de las regiones', roster, [9, 8, 7, 8, 9.5, 6]);

  for (const [date, records] of [
    ['2026-11-09', []],
    ['2026-11-10', [{ enrollmentId: byName('Kevin'), status: 'ABSENT' }]],
    ['2026-11-11', [{ enrollmentId: byName('Daniela'), status: 'ABSENT' }, { enrollmentId: byName('Samuel'), status: 'LATE', minutesLate: 10 }]],
    ['2026-11-12', [{ enrollmentId: byName('Kevin'), status: 'ABSENT' }]],
    ['2026-11-13', []],
  ]) {
    await call(maria, 'PUT', '/attendance/bulk', { courseId: ec.course.id, date, records });
  }

  const rosa = await login('representante.ec@demo.sge.test');
  const daniela = roster.find((r) => r.firstName === 'Daniela');
  await call(rosa, 'POST', `/students/${daniela.studentId}/justifications`, {
    fromDate: '2026-11-11', toDate: '2026-11-11', reason: 'Cita con el odontólogo en la mañana.',
  });

  const task = await call(jorge, 'POST', `/course-subjects/${subject('Ciencias Naturales')}/assignments`, {
    periodId: t1.id, categoryId: cat('INSUMOS'), title: 'Maqueta del sistema solar', type: 'PROJECT', maxScore: 20,
    instructions: 'En grupos de tres, construyan una maqueta a escala del sistema solar y preparen una exposición de cinco minutos.',
    dueAt: '2026-11-27T23:59:00-05:00',
    rubric: [{ criterion: 'Precisión científica', maxPoints: 8 }, { criterion: 'Exposición', maxPoints: 6 }, { criterion: 'Creatividad', maxPoints: 6 }],
    attachments: [{ title: 'Video de referencia', url: 'https://es.wikipedia.org/wiki/Sistema_solar' }],
  });
  await call(jorge, 'POST', `/assignments/${task.id}/publish`);
  const reading = await call(maria, 'POST', `/course-subjects/${subject('Lengua y Literatura')}/assignments`, {
    periodId: t1.id, title: 'Lectura: «Cuentos de la selva»', instructions: 'Lee los tres primeros cuentos y escribe un resumen de media página de cada uno.',
    dueAt: '2026-11-20T23:59:00-05:00',
  });
  await call(maria, 'POST', `/assignments/${reading.id}/publish`);
  console.log('  Ecuador: 8.º EGB A con 6 estudiantes, 4 materias, notas del primer trimestre, asistencia y 2 tareas.');
}

// ------------------------------------------------------------------- ITALIA
const it = await school({
  directorEmail: 'director.it@demo.sge.test',
  scheme: 'QUADRIMESTRI', start: '2026-09-14', end: '2027-06-10', section: 'B',
  gradeFilter: (g) => g.levelCode === 'SECONDARIA_I' && g.yearNumber === 2,
  teachers: [{ email: 'docente.it@demo.sge.test', firstName: 'Giulia', lastName: 'Romano' }],
  subjects: [
    { code: 'ITA', name: 'Italiano', teacher: 'docente.it@demo.sge.test', hours: 6 },
    { code: 'MAT', name: 'Matematica', teacher: 'docente.it@demo.sge.test', hours: 6 },
  ],
  students: [
    { email: 'studente.it@demo.sge.test', firstName: 'Marco', lastName: 'Esposito' },
    { email: 'sofia.esposito@demo.sge.test', firstName: 'Sofia', lastName: 'Esposito' },
    { email: 'luca.ferrari@demo.sge.test', firstName: 'Luca', lastName: 'Ferrari' },
    { email: 'chiara.ricci@demo.sge.test', firstName: 'Chiara', lastName: 'Ricci' },
  ],
  guardian: { email: 'genitore.it@demo.sge.test', firstName: 'Paola', lastName: 'Esposito', relationship: 'madre' },
});

if (it) {
  const giulia = await login('docente.it@demo.sge.test');
  const [q1] = it.year.periods;
  const cat = (code) => it.year.gradeCategories.find((c) => c.code === code).id;
  const subject = (name) => it.subjects.find((s) => s.subject.name === name).courseSubjectId;
  await grades(giulia, subject('Matematica'), q1, cat('SCRITTO'), 'Verifica: equazioni', it.roster, [7, 5.5, 8, 6]);
  await grades(giulia, subject('Matematica'), q1, cat('ORALE'), 'Interrogazione', it.roster, [6.5, 6, 7.5, 5]);
  await grades(giulia, subject('Italiano'), q1, cat('SCRITTO'), 'Tema argomentativo', it.roster, [8, 7, 6.5, 7]);
  const lesson = await call(giulia, 'POST', `/course-subjects/${subject('Matematica')}/lesson-sessions`, {
    date: '2026-11-13', hourIndex: 2, topic: 'Equazioni di primo grado', homeworkNote: 'Esercizi 4–9 pag. 112',
  });
  const marco = it.roster.find((r) => r.firstName === 'Marco').enrollmentId;
  await call(giulia, 'PUT', '/attendance/bulk', {
    courseId: it.course.id, date: '2026-11-13', lessonSessionId: lesson.id, records: [{ enrollmentId: marco, status: 'ABSENT' }],
  });
  console.log('  Italia: 2ª Secondaria I grado B con 4 estudiantes, voti del primo quadrimestre y una lezione firmata.');
}

console.log('\nCuentas (contraseña = SEED_PASSWORD de apps/api/.env):');
for (const email of [
  'director.ec@demo.sge.test', 'docente.ec@demo.sge.test', 'estudiante.ec@demo.sge.test', 'representante.ec@demo.sge.test',
  'director.it@demo.sge.test', 'docente.it@demo.sge.test', 'studente.it@demo.sge.test', 'genitore.it@demo.sge.test',
]) console.log(`  ${email}`);
