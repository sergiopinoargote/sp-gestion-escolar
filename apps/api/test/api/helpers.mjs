// Utilidades compartidas por las pruebas de API.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const envFile = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

export const BASE = process.env.API_URL ?? `http://localhost:${process.env.PORT ?? 3000}/api/v1`;
export const PASSWORD = process.env.SEED_PASSWORD;
export const ADMIN = { email: process.env.SUPER_ADMIN_EMAIL, password: process.env.SUPER_ADMIN_PASSWORD };

export async function call(method, path, { token, body, cookie } = {}) {
  const response = await fetch(BASE + path, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(cookie ? { cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  const setCookie = response.headers.getSetCookie().find((c) => c.startsWith('refresh_token='));
  return {
    status: response.status,
    data: text ? JSON.parse(text) : null,
    cookie: setCookie?.split(';')[0],
    rawCookie: setCookie,
  };
}

let passed = 0;
export async function check(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✔ ${name}`);
}
export const summary = () => console.log(`\n✔ ${passed} comprobaciones pasaron\n`);

export const login = (email, password = PASSWORD) => call('POST', '/auth/login', { body: { email, password } });

// ---------------------------------------------------------------- escenario
export const stamp = Date.now();
export const mail = (name) => `${name}.${stamp}@demo.sge.test`;
export const PASS = `Clave-${stamp}-segura`;
const code = (prefix) => `${prefix}${String(stamp).slice(-8)}`;

export async function upload(token, bytes, name, type) {
  const form = new FormData();
  form.append('file', new Blob([bytes], { type }), name);
  const response = await fetch(`${BASE}/files`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form });
  return { status: response.status, data: await response.json() };
}

/** Monta una escuela mínima: docente, dos estudiantes, curso con una materia y matrículas. */
export async function setupSchool(directorEmail, { scheme, start, end, gradeFilter }) {
  const director = (await login(directorEmail)).data.accessToken;
  const post = (path, body) => call('POST', path, { token: director, body });
  const create = async (body) => {
    const r = await post('/users', { password: PASS, ...body });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    return { ...r.data, token: (await login(r.data.email, PASS)).data.accessToken };
  };

  const teacher = await create({ role: 'TEACHER', email: mail(`t.${scheme}`), firstName: 'Tina', lastName: 'Docente' });
  const guardian = await create({ role: 'GUARDIAN', email: mail(`g.${scheme}`), firstName: 'Gina', lastName: 'Madre' });
  const uncle = await create({ role: 'GUARDIAN', email: mail(`u.${scheme}`), firstName: 'Ugo', lastName: 'Tio' });
  const ana = await create({
    role: 'STUDENT', email: mail(`a.${scheme}`), firstName: 'Ana', lastName: 'Alfa',
    guardians: [
      { email: guardian.email, firstName: 'Gina', lastName: 'Madre', relationship: 'madre', isPrimary: true },
      { email: uncle.email, firstName: 'Ugo', lastName: 'Tio', relationship: 'tío', canJustify: false },
    ],
  });
  const beto = await create({ role: 'STUDENT', email: mail(`b.${scheme}`), firstName: 'Beto', lastName: 'Beta' });

  await post('/grade-levels/generate', {});
  const grade = (await call('GET', '/grade-levels', { token: director })).data.find(gradeFilter);
  const year = (await post('/academic-years', { name: `Y-${stamp}`, periodScheme: scheme, startDate: start, endDate: end, isCurrent: true })).data;
  const subject = (await post('/subjects', { code: code('A'), name: 'Matemática' })).data;
  const course = (await post('/courses', { academicYearId: year.id, gradeLevelId: grade.id, section: 'A' })).data;
  const withSubject = await call('PUT', `/courses/${course.id}/subjects`, {
    token: director, body: { items: [{ subjectId: subject.id, teacherId: teacher.id, weeklyHours: 5 }] },
  });
  await post(`/courses/${course.id}/enrollments`, { studentIds: [ana.student.studentId, beto.student.studentId] });
  const roster = (await call('GET', `/courses/${course.id}/students`, { token: director })).data;
  const enrollment = (student) => roster.find((r) => r.studentId === student.student.studentId).enrollmentId;

  return {
    director, teacher, guardian, uncle, ana, beto, course, year, subject,
    courseSubjectId: withSubject.data.subjects[0].courseSubjectId,
    anaEnrollment: enrollment(ana), betoEnrollment: enrollment(beto),
  };
}

