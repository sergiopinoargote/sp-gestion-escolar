// Escuela de demostración completa con datos ficticios, cargada a través de la API para que todo
// (promedios, conducta, justificativos) se calcule igual que en el uso real.
//
//   Unidad Educativa Demostración Los Andes (Ecuador, año 2026-2027, trimestres)
//   - Rector y vicerrectora (rol Dirección), 20 docentes, 200 estudiantes con su representante
//   - 8 cursos (7.º a 10.º EGB, paralelos A y B), 8 materias por curso
//   - Primer trimestre: 5 calificaciones por materia, asistencia diaria con faltas y atrasos,
//     justificativos (aprobados, rechazados y pendientes), conducta, tareas (una en línea) y libros
//
// Uso (con la API en marcha):  API_URL=http://localhost:3002/api/v1 npm run db:demo:escuela
// Contraseña de todas las cuentas: SEED_PASSWORD de apps/api/.env. Los correos terminan en @demo-sp.test.
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const envFile = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const BASE = process.env.API_URL ?? `http://localhost:${process.env.PORT ?? 3000}/api/v1`;
const PASSWORD = process.env.SEED_PASSWORD;
const SCHOOL = 'Unidad Educativa Demostración Los Andes';
const DOMAIN = 'demo-sp.test';

// Aleatorio reproducible: la misma escuela cada vez que se carga.
let seed = 20261116;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (list) => list[Math.floor(rand() * list.length)];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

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
const login = async (email, password = PASSWORD) => (await call(null, 'POST', '/auth/login', { email, password })).accessToken;
const step = (text) => console.log(`  · ${text}`);

// ---------------------------------------------------------------- nombres ficticios
const MALE = ['Mateo', 'Santiago', 'Sebastián', 'Nicolás', 'Diego', 'Daniel', 'Samuel', 'Martín', 'Joaquín', 'Emilio',
  'Andrés', 'Benjamín', 'Tomás', 'Gabriel', 'Lucas', 'Alejandro', 'David', 'Felipe', 'Isaac', 'Leonardo'];
const FEMALE = ['Valentina', 'Camila', 'Sofía', 'Isabella', 'Daniela', 'Valeria', 'Emilia', 'Martina', 'Antonella', 'Mariana',
  'Paula', 'Renata', 'Victoria', 'Ana Paula', 'Luciana', 'Sara', 'Abigail', 'Fernanda', 'Gabriela', 'Julieta'];
const SURNAMES = ['Andrade', 'Benítez', 'Cabrera', 'Calle', 'Cedeño', 'Chávez', 'Cordero', 'Córdova', 'Espinoza', 'Guamán',
  'Jaramillo', 'León', 'Loja', 'Maldonado', 'Molina', 'Morales', 'Ochoa', 'Ordóñez', 'Palacios', 'Peñafiel',
  'Quezada', 'Ramírez', 'Rivera', 'Sánchez', 'Sarmiento', 'Tapia', 'Torres', 'Valdivieso', 'Vázquez', 'Zhunio'];
const slug = (text) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, '');
const usedEmails = new Set();
function person(sex = rand() < 0.5 ? 'F' : 'M', firstSurname = pick(SURNAMES)) {
  const firstName = pick(sex === 'F' ? FEMALE : MALE);
  const lastName = `${firstSurname} ${pick(SURNAMES)}`;
  let email = `${slug(firstName)}.${slug(lastName.split(' ')[0])}@${DOMAIN}`;
  for (let n = 2; usedEmails.has(email); n += 1) email = `${slug(firstName)}.${slug(lastName.split(' ')[0])}${n}@${DOMAIN}`;
  usedEmails.add(email);
  return { firstName, lastName, email, sex };
}

// ---------------------------------------------------------------- calendario del 1.er trimestre
const HOLIDAYS = new Set(['2026-10-09', '2026-11-02', '2026-11-03']);
const schoolDays = [];
for (let d = new Date('2026-09-01T12:00:00Z'); d <= new Date('2026-11-13T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) {
  const iso = d.toISOString().slice(0, 10);
  if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6 && !HOLIDAYS.has(iso)) schoolDays.push(iso);
}

/** PDF mínimo de N páginas para los libros de ejemplo. */
function samplePdf(title, pages) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>'];
  const font = 3 + pages * 2;
  objects.push(`<< /Type /Pages /Kids [${Array.from({ length: pages }, (_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${pages} >>`);
  for (let i = 0; i < pages; i += 1) {
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${4 + i * 2} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`);
    const text = `BT /F1 30 Tf 70 440 Td (${title} - Pagina ${i + 1}) Tj ET`;
    objects.push(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
  }
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let out = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

// ================================================================ carga
console.log(`Escuela de demostración en ${BASE}`);
const admin = await login(process.env.SUPER_ADMIN_EMAIL, process.env.SUPER_ADMIN_PASSWORD);
if ((await call(admin, 'GET', '/platform/institutions')).some((i) => i.name === SCHOOL)) {
  console.log(`«${SCHOOL}» ya existe; no se carga de nuevo.`);
  process.exit(0);
}

// 1. Institución, rector y vicerrectora
const rector = { firstName: 'Patricio', lastName: 'Salazar Cordero', email: `rector@${DOMAIN}` };
await call(admin, 'POST', '/platform/institutions', {
  name: SCHOOL, countryCode: 'EC', city: 'Cuenca', officialCode: '01H09999',
  director: { ...rector, password: PASSWORD },
});
const director = await login(rector.email);
const post = (path, body) => call(director, 'POST', path, body);
await post('/users', { role: 'DIRECTOR', email: `vicerrectora@${DOMAIN}`, firstName: 'Gabriela', lastName: 'Ortiz Vintimilla', password: PASSWORD });
step('institución con rector y vicerrectora');

// 2. Año lectivo, grados y materias
const year = await post('/academic-years', { name: '2026-2027', periodScheme: 'TRIMESTRES', startDate: '2026-09-01', endDate: '2027-06-30', isCurrent: true });
const [t1] = year.periods;
const category = (code) => year.gradeCategories.find((c) => c.code === code).id;
await post('/grade-levels/generate', {});
const levels = await call(director, 'GET', '/grade-levels');
const SUBJECTS = [
  ['MAT', 'Matemática', 'Matemática', 5], ['LEN', 'Lengua y Literatura', 'Lengua y Literatura', 5],
  ['CN', 'Ciencias Naturales', 'Ciencias Naturales', 4], ['CS', 'Estudios Sociales', 'Ciencias Sociales', 3],
  ['ING', 'Inglés', 'Lengua Extranjera', 5], ['EF', 'Educación Física', 'Educación Física', 3],
  ['ECA', 'Educación Cultural y Artística', 'Educación Cultural y Artística', 2], ['INF', 'Informática', 'Interdisciplinar', 2],
];
const subjects = [];
for (const [code, name, area, hours] of SUBJECTS) subjects.push({ ...(await post('/subjects', { code, name, area })), hours });
step(`año 2026-2027 con ${year.periods.length} trimestres, grados y ${subjects.length} materias`);

// 3. Docentes (20). Cada uno con 3–4 clases y los 8 primeros como tutores.
const teachers = [];
for (let i = 0; i < 20; i += 1) {
  const p = person();
  const created = await post('/users', { role: 'TEACHER', email: p.email, firstName: p.firstName, lastName: p.lastName, password: PASSWORD, phone: `09${String(80000000 + i * 1237).slice(0, 8)}` });
  teachers.push({ ...created, name: `${p.firstName} ${p.lastName}` });
}
step('20 docentes');

// 4. Cursos: 7.º a 10.º EGB, paralelos A y B, con 8 materias
const courses = [];
let slot = 0;
for (const yearNumber of [7, 8, 9, 10]) {
  const level = levels.find((g) => g.levelCode === 'EGB' && g.yearNumber === yearNumber);
  for (const section of ['A', 'B']) {
    const tutor = teachers[courses.length];
    const course = await post('/courses', { academicYearId: year.id, gradeLevelId: level.id, section, tutorId: tutor.id, capacity: 30 });
    const items = subjects.map((s) => ({ subjectId: s.id, teacherId: teachers[slot++ % 20].id, weeklyHours: s.hours }));
    const withSubjects = await call(director, 'PUT', `/courses/${course.id}/subjects`, { items });
    courses.push({ ...course, level, section, tutor, subjects: withSubjects.subjects, name: `${level.name} ${section}` });
  }
}
step('8 cursos (7.º a 10.º EGB, A y B) con sus materias y tutores');

// 5. Estudiantes (25 por curso) con su representante
const students = [];
for (const course of courses) {
  const ids = [];
  for (let i = 0; i < 25; i += 1) {
    const kid = person();
    // El representante comparte el primer apellido del estudiante.
    const parent = person(rand() < 0.7 ? 'F' : 'M', kid.lastName.split(' ')[0]);
    await post('/users', { role: 'GUARDIAN', email: parent.email, firstName: parent.firstName, lastName: parent.lastName, password: PASSWORD });
    const created = await post('/users', {
      role: 'STUDENT', email: kid.email, firstName: kid.firstName, lastName: kid.lastName, password: PASSWORD,
      guardians: [{ email: parent.email, firstName: parent.firstName, lastName: parent.lastName, relationship: parent.sex === 'F' ? 'madre' : 'padre', isPrimary: true }],
    });
    // Perfil de cada estudiante: nivel académico y tendencia a faltar o atrasarse.
    const ability = clamp(7.6 + (rand() + rand() + rand() - 1.5) * 2.2, 4.2, 9.9);
    const absenceRate = rand() < 0.12 ? 0.09 : 0.025;
    const lateRate = rand() < 0.15 ? 0.14 : 0.04;
    students.push({ ...created, kid, parent, course, ability, absenceRate, lateRate });
    ids.push(created.student.studentId);
  }
  await post(`/courses/${course.id}/enrollments`, { studentIds: ids });
  const roster = await call(director, 'GET', `/courses/${course.id}/students`);
  for (const s of students.filter((x) => x.course === course)) {
    s.enrollmentId = roster.find((r) => r.studentId === s.student.studentId).enrollmentId;
  }
}
step('200 estudiantes matriculados, cada uno con su representante');

// 6. Calificaciones del 1.er trimestre: 4 insumos y la evaluación sumativa por materia
const tokens = new Map();
const tokenOf = async (teacher) => {
  if (!tokens.has(teacher.id)) tokens.set(teacher.id, await login(teacher.email));
  return tokens.get(teacher.id);
};
const teacherById = (id) => teachers.find((t) => t.id === id);
const ITEMS = [
  ['Lección escrita 1', 'INSUMOS', '2026-09-18'], ['Deber: ejercicios de la unidad 1', 'INSUMOS', '2026-10-02'],
  ['Proyecto en grupo', 'INSUMOS', '2026-10-23'], ['Lección oral', 'INSUMOS', '2026-11-06'],
  ['Evaluación del trimestre', 'SUMATIVA', '2026-11-12'],
];
for (const course of courses) {
  for (const cs of course.subjects) {
    const teacher = await tokenOf(teacherById(cs.teacher.id));
    const bias = (rand() - 0.5) * 0.8; // unas materias se le dan mejor al curso que otras
    for (const [title, code, date] of ITEMS) {
      const item = await call(teacher, 'POST', `/course-subjects/${cs.courseSubjectId}/grade-items`, {
        periodId: t1.id, categoryId: category(code), title, maxScore: 10, date,
      });
      const grades = students.filter((s) => s.course === course).map((s) => ({
        enrollmentId: s.enrollmentId,
        score: Math.round(clamp(s.ability + bias + (rand() - 0.5) * 2.4 - (code === 'SUMATIVA' ? 0.4 : 0), 2, 10) * 4) / 4,
      }));
      await call(teacher, 'PUT', `/grade-items/${item.id}/grades`, { grades });
    }
  }
}
step(`calificaciones: ${courses.length * 8 * ITEMS.length} actividades con notas de los 25 estudiantes de cada curso`);

// 7. Asistencia diaria con faltas, atrasos y salidas anticipadas
const absences = [];
let lateCount = 0;
for (const course of courses) {
  const tutor = await tokenOf(course.tutor);
  for (const date of schoolDays) {
    const records = [];
    for (const s of students.filter((x) => x.course === course)) {
      const r = rand();
      if (r < s.absenceRate) {
        records.push({ enrollmentId: s.enrollmentId, status: 'ABSENT' });
        absences.push({ student: s, date });
      } else if (r < s.absenceRate + s.lateRate) {
        records.push({ enrollmentId: s.enrollmentId, status: 'LATE', minutesLate: 5 + Math.floor(rand() * 26) });
        lateCount += 1;
      } else if (r < s.absenceRate + s.lateRate + 0.004) {
        records.push({ enrollmentId: s.enrollmentId, status: 'EARLY_EXIT', note: 'Retirado por su representante' });
      }
    }
    await call(tutor, 'PUT', '/attendance/bulk', { courseId: course.id, date, records });
  }
}
step(`asistencia de ${schoolDays.length} días lectivos: ${absences.length} faltas y ${lateCount} atrasos`);

// 8. Justificativos: los representantes justifican parte de las faltas; la dirección revisa casi todos
const REASONS = ['Cita médica', 'Cuadro gripal con certificado médico', 'Calamidad doméstica', 'Viaje familiar por fallecimiento de un familiar', 'Control odontológico'];
const guardianTokens = new Map();
let pending = 0;
for (const absence of absences.filter(() => rand() < 0.45)) {
  const s = absence.student;
  if (!guardianTokens.has(s.parent.email)) guardianTokens.set(s.parent.email, await login(s.parent.email));
  const justification = await call(guardianTokens.get(s.parent.email), 'POST', `/students/${s.student.studentId}/justifications`, {
    fromDate: absence.date, toDate: absence.date, reason: pick(REASONS),
  });
  const r = rand();
  if (r < 0.75) await call(director, 'PATCH', `/justifications/${justification.id}/review`, { status: 'APPROVED' });
  else if (r < 0.85) await call(director, 'PATCH', `/justifications/${justification.id}/review`, { status: 'REJECTED', reviewNote: 'Falta el certificado que respalde la ausencia.' });
  else pending += 1;
}
step(`justificativos enviados por ${guardianTokens.size} representantes (${pending} quedan pendientes de revisar)`);

// 9. Conducta del 1.er trimestre (la registra el tutor)
const CONDUCT_NOTES = { A: 'Muy respetuoso y participativo.', B: 'Cumple con las normas de convivencia.', C: 'Debe mejorar la puntualidad y el orden.' };
for (const course of courses) {
  const tutor = await tokenOf(course.tutor);
  const items = students.filter((s) => s.course === course).map((s) => {
    const code = s.lateRate > 0.1 || s.absenceRate > 0.05 ? (rand() < 0.5 ? 'C' : 'B') : rand() < 0.65 ? 'A' : 'B';
    return { enrollmentId: s.enrollmentId, qualitativeCode: code, comment: CONDUCT_NOTES[code] };
  });
  await call(tutor, 'PUT', `/courses/${course.id}/conduct-grades`, { periodId: t1.id, items });
}
step('conducta del primer trimestre de los 8 cursos');

// 10. Biblioteca: texto del estudiante de Matemática y Lengua por grado, y una guía docente
const uploadBook = async (bytes, name) => {
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: 'application/pdf' }), name);
  const response = await fetch(`${BASE}/library/files`, { method: 'POST', headers: { authorization: `Bearer ${director}` }, body: form });
  if (!response.ok) throw new Error(`POST /library/files → ${response.status} ${await response.text()}`);
  return response.json();
};
const books = {};
for (const yearNumber of [7, 8, 9, 10]) {
  const level = levels.find((g) => g.levelCode === 'EGB' && g.yearNumber === yearNumber);
  for (const [code, kind] of [['MAT', 'STUDENT_TEXT'], ['LEN', 'STUDENT_TEXT'], ['MAT', 'TEACHER_GUIDE']]) {
    const subject = subjects.find((s) => s.code === code);
    const title = `${kind === 'TEACHER_GUIDE' ? 'Guía del docente · ' : ''}${subject.name} ${yearNumber}.º EGB`;
    const file = await uploadBook(samplePdf(`${slug(subject.name)} ${yearNumber}`, 18), `${title}.pdf`);
    const book = await post('/library/resources', {
      kind, title, publisher: 'Ministerio de Educación del Ecuador', edition: '2026', fileId: file.id,
      gradeLevelId: level.id, subjectId: subject.id, rightsConfirmed: true, pageCount: 18,
      units: [
        { number: 1, title: 'Unidad 1', startPage: 1, endPage: 6 },
        { number: 2, title: 'Unidad 2', startPage: 7, endPage: 12 },
        { number: 3, title: 'Unidad 3', startPage: 13, endPage: 18 },
      ],
    });
    if (kind === 'STUDENT_TEXT') books[`${code}-${yearNumber}`] = book;
  }
}
step('12 libros en la biblioteca (Matemática y Lengua por grado, y guías docentes)');

// 11. Tareas: en cada curso, un deber de Lengua y una tarea en línea de Matemática
const studentTokens = new Map();
const studentToken = async (s) => {
  if (!studentTokens.has(s.kid.email)) studentTokens.set(s.kid.email, await login(s.kid.email));
  return studentTokens.get(s.kid.email);
};
for (const course of courses) {
  const yn = course.level.yearNumber;
  const lang = course.subjects.find((x) => x.subject.code === 'LEN');
  const math = course.subjects.find((x) => x.subject.code === 'MAT');
  const langTeacher = await tokenOf(teacherById(lang.teacher.id));
  const mathTeacher = await tokenOf(teacherById(math.teacher.id));

  const essay = await call(langTeacher, 'POST', `/course-subjects/${lang.courseSubjectId}/assignments`, {
    periodId: t1.id, categoryId: category('INSUMOS'), title: 'Ensayo: mi lugar favorito de Cuenca', type: 'HOMEWORK', maxScore: 10,
    instructions: 'Escribe un ensayo de una página sobre tu lugar favorito de la ciudad: descríbelo y explica por qué es especial para ti.',
    dueAt: '2026-11-20T23:59:00-05:00', allowLate: true,
  });
  await call(langTeacher, 'POST', `/assignments/${essay.id}/publish`);
  const quiz = await call(mathTeacher, 'POST', `/course-subjects/${math.courseSubjectId}/assignments`, {
    periodId: t1.id, categoryId: category('INSUMOS'), title: 'Repaso en línea: números enteros', type: 'LESSON',
    instructions: 'Responde las tres preguntas. Puedes consultar la unidad 1 del libro.', dueAt: '2026-11-25T23:59:00-05:00',
    questions: [
      { kind: 'MULTIPLE_CHOICE', prompt: '¿Cuánto es −7 + 4?', options: ['−11', '−3', '3', '11'], correct: 1, points: 4, resourceId: books[`MAT-${yn}`].id, pageFrom: 2, pageTo: 4 },
      { kind: 'TRUE_FALSE', prompt: 'El valor absoluto de −5 es 5.', correct: true, points: 2 },
      { kind: 'TEXT', prompt: 'Escribe un ejemplo de la vida diaria donde uses números negativos.', points: 4 },
    ],
  });
  await call(mathTeacher, 'POST', `/assignments/${quiz.id}/publish`);
  const [mc, tf, written] = quiz.questions;

  const roster = students.filter((s) => s.course === course);
  const essayRows = [];
  for (const s of roster) {
    const token = await studentToken(s);
    if (rand() < 0.8) {
      const sub = await call(token, 'PUT', `/assignments/${essay.id}/submission`, {
        submit: true, textAnswer: `Mi lugar favorito es ${pick(['el Parque Calderón', 'el río Tomebamba', 'el mirador de Turi', 'el Barranco', 'el Parque de la Madre'])}. Me gusta porque ${pick(['voy con mi familia los domingos', 'es tranquilo y se ve toda la ciudad', 'ahí aprendí a montar bicicleta', 'tiene mucha historia'])}.`,
      });
      essayRows.push({ s, sub });
    }
    if (rand() < 0.75) {
      const good = s.ability > 7;
      await call(token, 'PUT', `/assignments/${quiz.id}/submission`, {
        submit: true,
        answers: [
          { questionId: mc.id, choice: good || rand() < 0.5 ? 1 : 2 },
          { questionId: tf.id, value: good || rand() < 0.6 },
          { questionId: written.id, text: pick(['Cuando la temperatura baja de cero en el páramo.', 'Cuando debo dinero a un amigo.', 'En un ascensor que baja al subsuelo.', 'Para el saldo de una cuenta en rojo.']) },
        ],
      });
    }
  }
  // La docente de Lengua ya calificó la mitad de los ensayos.
  for (const { s, sub } of essayRows.slice(0, Math.floor(essayRows.length / 2))) {
    const score = Math.round(clamp(s.ability + (rand() - 0.5) * 2, 4, 10) * 2) / 2;
    await call(langTeacher, 'PATCH', `/submissions/${sub.id}/grade`, { score, feedback: score >= 8 ? 'Muy buena descripción.' : 'Revisa la ortografía y desarrolla más tus ideas.' });
  }
}
step('16 tareas publicadas: ensayos (la mitad ya calificados) y repasos en línea con respuestas de los estudiantes');

// ---------------------------------------------------------------- resumen
const first = students[0];
console.log(`
Listo: «${SCHOOL}». Contraseña de todas las cuentas: la de SEED_PASSWORD (apps/api/.env).
  Rector:        ${rector.email}
  Vicerrectora:  vicerrectora@${DOMAIN}
  Docente tutor: ${courses[0].tutor.email}   (tutor de ${courses[0].name})
  Estudiante:    ${first.kid.email}   (${first.kid.firstName} ${first.kid.lastName}, ${first.course.name})
  Representante: ${first.parent.email}
`);
