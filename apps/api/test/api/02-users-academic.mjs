// Usuarios, representantes, grados, materias, cursos y matrículas.
import assert from 'node:assert/strict';
import { call, check, login, summary } from './helpers.mjs';

const stamp = Date.now();
const mail = (name) => `${name}.${stamp}@demo.sge.test`;
const TEACHER_PASSWORD = `Docente-${stamp}-clave`;

const director = (await login('director.ec@demo.sge.test')).data;
const token = director.accessToken;
const itToken = (await login('director.it@demo.sge.test')).data.accessToken;
const post = (path, body, t = token) => call('POST', path, { token: t, body });

console.log('Usuarios');

let teacher;
await check('crear docente con contraseña → activo y puede iniciar sesión', async () => {
  const r = await post('/users', {
    role: 'TEACHER', email: mail('Profe.Uno'), firstName: 'Carla', lastName: 'Mena', password: TEACHER_PASSWORD,
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  teacher = r.data;
  assert.equal(teacher.status, 'ACTIVE');
  assert.equal(teacher.email, mail('profe.uno'), 'el correo se guarda en minúsculas');
  assert.deepEqual(teacher.roles, ['TEACHER']);
  assert.equal(teacher.passwordHash, undefined, 'nunca se expone el hash');
  const session = await login(teacher.email, TEACHER_PASSWORD);
  assert.equal(session.status, 200);
  teacher.token = session.data.accessToken;
});

let studentA;
let studentB;
await check('crear estudiante con representante en una sola llamada', async () => {
  const r = await post('/users', {
    role: 'STUDENT', email: mail('ana'), firstName: 'Ana', lastName: 'Zambrano', nationalId: `A${stamp}`,
    student: { birthDate: '2013-04-22', studentCode: `2026-${stamp}` },
    guardians: [{ email: mail('mama'), firstName: 'Rosa', lastName: 'Vera', relationship: 'madre', isPrimary: true }],
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  studentA = r.data;
  assert.equal(studentA.status, 'INVITED');
  assert.equal(studentA.student.birthDate, '2013-04-22');
  assert.equal(studentA.student.guardians.length, 1);
  assert.equal(studentA.student.guardians[0].canJustify, true);
  assert.equal((await login(studentA.email, 'cualquier-cosa')).status, 401, 'sin contraseña no puede entrar');
});

await check('un segundo hijo reutiliza la cuenta del mismo representante', async () => {
  const r = await post('/users', {
    role: 'STUDENT', email: mail('beto'), firstName: 'Beto', lastName: 'Alava',
    guardians: [{ email: mail('mama'), firstName: 'Rosa', lastName: 'Vera', relationship: 'madre' }],
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  studentB = r.data;
  assert.equal(studentB.student.guardians[0].userId, studentA.student.guardians[0].userId);
  const guardian = await call('GET', `/users/${studentA.student.guardians[0].userId}`, { token });
  assert.deepEqual(guardian.data.roles, ['GUARDIAN']);
  assert.equal(guardian.data.guardianOf.length, 2);
});

await check('validaciones: correo duplicado, fecha imposible, rol y representantes incoherentes', async () => {
  const duplicate = await post('/users', { role: 'TEACHER', email: mail('ana'), firstName: 'X', lastName: 'Y' });
  assert.equal(duplicate.status, 409);
  const badDate = await post('/users', {
    role: 'STUDENT', email: mail('fecha'), firstName: 'X', lastName: 'Y', student: { birthDate: '2013-02-30' },
  });
  assert.equal(badDate.data.code, 'INVALID_DATE');
  const notStudent = await post('/users', {
    role: 'TEACHER', email: mail('otro'), firstName: 'X', lastName: 'Y', student: { studentCode: '1' },
  });
  assert.equal(notStudent.data.code, 'NOT_A_STUDENT');
  const superAdmin = await post('/users', { role: 'SUPER_ADMIN', email: mail('root'), firstName: 'X', lastName: 'Y' });
  assert.equal(superAdmin.status, 400, 'un director no puede crear administradores de plataforma');
  const twoPrimary = await post('/users', {
    role: 'STUDENT', email: mail('dos'), firstName: 'X', lastName: 'Y',
    guardians: [
      { email: mail('g1'), firstName: 'A', lastName: 'B', relationship: 'padre', isPrimary: true },
      { email: mail('g2'), firstName: 'C', lastName: 'D', relationship: 'madre', isPrimary: true },
    ],
  });
  assert.equal(twoPrimary.data.code, 'MULTIPLE_PRIMARY_GUARDIANS');
  const failed = await call('GET', `/users?q=${mail('g1')}`, { token });
  assert.equal(failed.data.meta.total, 0, 'si la creación falla no queda ningún registro a medias');
});

await check('listado con filtro por rol, búsqueda y paginación', async () => {
  const r = await call('GET', `/users?role=STUDENT&q=${stamp}&pageSize=1`, { token });
  assert.equal(r.status, 200);
  assert.equal(r.data.meta.total, 2);
  assert.equal(r.data.data.length, 1);
  assert.equal(r.data.data[0].lastName, 'Alava', 'ordenado por apellido');
  assert.equal((await call('GET', '/users?pageSize=5000', { token })).status, 400);
});

await check('reemplazar representantes de un estudiante', async () => {
  const r = await call('PUT', `/students/${studentB.student.studentId}/guardians`, {
    token,
    body: { guardians: [{ email: mail('papa'), firstName: 'Luis', lastName: 'Alava', relationship: 'padre', canJustify: false }] },
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.student.guardians.map((g) => [g.firstName, g.canJustify]), [['Luis', false]]);
  const mama = await call('GET', `/users/${studentA.student.guardians[0].userId}`, { token });
  assert.equal(mama.data.guardianOf.length, 1, 'la madre sigue vinculada solo a Ana');
});

await check('editar, suspender y eliminar; la cuenta eliminada no puede entrar', async () => {
  const temp = await post('/users', {
    role: 'TEACHER', email: mail('temporal'), firstName: 'Temp', lastName: 'Oral', password: TEACHER_PASSWORD,
  });
  const session = await login(temp.data.email, TEACHER_PASSWORD);
  const patched = await call('PATCH', `/users/${temp.data.id}`, { token, body: { lastName: 'Editado', status: 'SUSPENDED' } });
  assert.equal(patched.data.lastName, 'Editado');
  assert.equal((await login(temp.data.email, TEACHER_PASSWORD)).status, 401, 'suspendido no entra');
  assert.equal((await call('POST', '/auth/refresh', { cookie: session.cookie })).status, 401, 'y se cierran sus sesiones');

  assert.equal((await call('DELETE', `/users/${temp.data.id}`, { token })).status, 204);
  assert.equal((await call('GET', `/users/${temp.data.id}`, { token })).status, 404);
  assert.equal((await call('DELETE', `/users/${director.user.id}`, { token })).data.code, 'CANNOT_DELETE_SELF');
});

await check('permisos y aislamiento: docente no gestiona usuarios; Italia no ve los de Ecuador', async () => {
  assert.equal((await call('GET', '/users', { token: teacher.token })).status, 403);
  assert.equal((await call('GET', `/users/${studentA.id}`, { token: itToken })).status, 404);
  assert.equal((await call('DELETE', `/users/${studentA.id}`, { token: itToken })).status, 404);
  const put = await call('PUT', `/students/${studentA.student.studentId}/guardians`, { token: itToken, body: { guardians: [] } });
  assert.equal(put.status, 404);
});

console.log('Gestión académica');

let grade8;
await check('generar grados desde el perfil: 16 en Ecuador, 23 en Italia, sin duplicar', async () => {
  const ec = await post('/grade-levels/generate', {});
  assert.equal(ec.status, 200, JSON.stringify(ec.data));
  assert.equal(ec.data.total, 16); // 10 EGB + 3 BGU × 2 modalidades
  assert.equal((await post('/grade-levels/generate', {})).data.created, 0);
  const it = await post('/grade-levels/generate', {}, itToken);
  assert.equal(it.data.total, 23); // 5 + 3 + 5 × 3 modalidades

  const list = (await call('GET', '/grade-levels', { token })).data;
  grade8 = list.find((g) => g.levelCode === 'EGB' && g.yearNumber === 8);
  assert.equal(grade8.name, '8.º EGB');
  assert.ok(list.some((g) => g.name === '3.º BGU Técnico'));
  const itList = (await call('GET', '/grade-levels', { token: itToken })).data;
  assert.ok(itList.some((g) => g.name === '5ª Liceo'));
  assert.equal((await post('/grade-levels', { levelCode: 'EGB', yearNumber: 8 })).status, 409);
  assert.equal((await post('/grade-levels', { levelCode: 'EGB', yearNumber: 11 })).data.code, 'INVALID_YEAR_NUMBER');
  assert.equal((await post('/grade-levels', { levelCode: 'PRIMARIA', yearNumber: 1 })).data.code, 'INVALID_LEVEL');
});

let math;
let language;
await check('crear materias; el código es único por institución', async () => {
  math = (await post('/subjects', { code: `m${String(stamp).slice(-8)}`, name: 'Matemática', area: 'Ciencias exactas' })).data;
  language = (await post('/subjects', { code: `l${String(stamp).slice(-8)}`, name: 'Lengua y Literatura' })).data;
  assert.match(math.code, /^M\d+$/, 'el código se normaliza a mayúsculas');
  assert.equal((await post('/subjects', { code: math.code, name: 'Otra' })).status, 409);
  assert.equal((await post('/subjects', { code: math.code, name: 'Matematica' }, itToken)).status, 201, 'otra institución sí puede usarlo');
});

let year;
let course;
await check('crear curso con tutor; paralelo duplicado → 409', async () => {
  year = (await post('/academic-years', { name: `AY-${stamp}`, startDate: '2026-09-01', endDate: '2027-06-30', isCurrent: true })).data;
  const body = { academicYearId: year.id, gradeLevelId: grade8.id, section: 'a', tutorId: teacher.id, capacity: 2 };
  const r = await post('/courses', body);
  assert.equal(r.status, 201, JSON.stringify(r.data));
  course = r.data;
  assert.equal(course.name, '8.º EGB A');
  assert.equal(course.tutor.lastName, 'Mena');
  assert.equal((await post('/courses', body)).status, 409);
  assert.equal((await post('/courses', { ...body, section: 'B', tutorId: studentA.id })).data.code, 'NOT_A_TEACHER');
  assert.equal((await post('/courses', { ...body, section: 'B' }, itToken)).status, 404, 'Italia no puede usar el año de Ecuador');
});

await check('asignar carga horaria y reemplazarla', async () => {
  const path = `/courses/${course.id}/subjects`;
  const first = await call('PUT', path, {
    token,
    body: { items: [
      { subjectId: math.id, teacherId: teacher.id, weeklyHours: 6 },
      { subjectId: language.id, teacherId: teacher.id, weeklyHours: 5 },
    ] },
  });
  assert.equal(first.status, 200, JSON.stringify(first.data));
  assert.deepEqual(first.data.subjects.map((s) => [s.subject.name, s.weeklyHours]), [['Lengua y Literatura', 5], ['Matemática', 6]]);

  const second = await call('PUT', path, { token, body: { items: [{ subjectId: math.id, teacherId: teacher.id, weeklyHours: 7 }] } });
  assert.deepEqual(second.data.subjects.map((s) => [s.subject.name, s.weeklyHours]), [['Matemática', 7]]);
  assert.equal(second.data.subjects[0].courseSubjectId, first.data.subjects[1].courseSubjectId, 'se actualiza, no se recrea');

  const student = await call('PUT', path, { token, body: { items: [{ subjectId: math.id, teacherId: studentA.id, weeklyHours: 6 }] } });
  assert.equal(student.data.code, 'NOT_A_TEACHER');
});

await check('matricular: idempotente, respeta el cupo y un solo curso por año', async () => {
  const path = `/courses/${course.id}/enrollments`;
  const ids = [studentA.student.studentId, studentB.student.studentId];
  const first = await post(path, { studentIds: ids });
  assert.equal(first.status, 200, JSON.stringify(first.data));
  assert.deepEqual(first.data, { enrolled: 2, alreadyEnrolled: 0, totalActive: 2 });
  assert.deepEqual((await post(path, { studentIds: ids })).data, { enrolled: 0, alreadyEnrolled: 2, totalActive: 2 });

  const third = (await post('/users', { role: 'STUDENT', email: mail('caro'), firstName: 'Caro', lastName: 'Bravo' })).data;
  const full = await post(path, { studentIds: [third.student.studentId] });
  assert.equal(full.data.code, 'COURSE_FULL');

  const courseB = (await post('/courses', { academicYearId: year.id, gradeLevelId: grade8.id, section: 'B' })).data;
  const elsewhere = await post(`/courses/${courseB.id}/enrollments`, { studentIds: [ids[0], third.student.studentId] });
  assert.equal(elsewhere.status, 409);
  assert.equal(elsewhere.data.details.students[0].course, '8.º EGB A');
  assert.equal((await call('GET', `/courses/${courseB.id}`, { token })).data.enrolled, 0, 'si uno falla no se matricula ninguno');

  assert.equal((await post(path, { studentIds: [studentA.id] })).data.code, 'STUDENTS_NOT_FOUND', 'se espera el id de estudiante, no el de usuario');
});

await check('nómina: la ven el director y el docente del curso, no otros docentes', async () => {
  const path = `/courses/${course.id}/students`;
  const asDirector = await call('GET', path, { token });
  assert.deepEqual(asDirector.data.map((s) => s.lastName), ['Alava', 'Zambrano']);
  assert.equal((await call('GET', path, { token: teacher.token })).status, 200);

  const outsider = (await login('docente.ec@demo.sge.test')).data.accessToken;
  assert.equal((await call('GET', path, { token: outsider })).status, 403);
  assert.equal((await call('GET', path, { token: itToken })).status, 404);
});

await check('listado de cursos del año actual y protección del año con cursos', async () => {
  const list = await call('GET', '/courses', { token });
  assert.deepEqual(list.data.map((c) => [c.name, c.enrolled]), [['8.º EGB A', 2], ['8.º EGB B', 0]]);
  assert.equal((await call('DELETE', `/academic-years/${year.id}`, { token })).data.code, 'YEAR_HAS_COURSES');
});

summary();
