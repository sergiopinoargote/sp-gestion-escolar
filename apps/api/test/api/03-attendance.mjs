// Asistencia diaria (Ecuador) y por hora de clase (Italia), archivos y justificativos.
import assert from 'node:assert/strict';
import { BASE, call, check, login, setupSchool as setup, summary, upload } from './helpers.mjs';

// ------------------------------------------------------------------ ECUADOR
console.log('Ecuador · asistencia diaria');
const ec = await setup('director.ec@demo.sge.test', {
  scheme: 'TRIMESTRES', start: '2026-09-01', end: '2027-06-30', gradeFilter: (g) => g.levelCode === 'EGB' && g.yearNumber === 9,
});
const outsider = (await login('docente.ec@demo.sge.test')).data.accessToken;
const bulk = (token, body) => call('PUT', '/attendance/bulk', { token, body: { courseId: ec.course.id, ...body } });
const summaryOf = async (token, student) => (await call('GET', `/students/${student.student.studentId}/attendance`, { token })).data.summary;

await check('el docente registra el día: solo envía las excepciones', async () => {
  const r = await bulk(ec.teacher.token, {
    date: '2026-10-05',
    records: [{ enrollmentId: ec.anaEnrollment, status: 'ABSENT' }, { enrollmentId: ec.betoEnrollment, status: 'LATE', minutesLate: 10, note: 'Tras el timbre' }],
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data, { saved: 2, summary: { PRESENT: 0, ABSENT: 1, LATE: 1, EARLY_EXIT: 0, JUSTIFIED: 0 } });
});

await check('volver a enviar corrige la hoja sin duplicar registros', async () => {
  const r = await bulk(ec.teacher.token, { date: '2026-10-05', records: [{ enrollmentId: ec.anaEnrollment, status: 'ABSENT' }] });
  assert.equal(r.data.summary.PRESENT, 1);
  const sheet = (await call('GET', `/courses/${ec.course.id}/attendance?date=2026-10-05`, { token: ec.teacher.token })).data;
  assert.equal(sheet.mode, 'DAILY');
  assert.equal(sheet.taken, true);
  assert.deepEqual(sheet.rows.map((row) => [row.student, row.status, row.minutesLate]), [['Alfa, Ana', 'ABSENT', null], ['Beta, Beto', 'PRESENT', null]]);
  const empty = (await call('GET', `/courses/${ec.course.id}/attendance?date=2026-10-06`, { token: ec.teacher.token })).data;
  assert.equal(empty.taken, false);
  assert.equal(empty.rows[0].status, null);
});

await check('validaciones: fecha futura, fuera del año, matrícula ajena, hora de clase en modo diario', async () => {
  assert.equal((await bulk(ec.teacher.token, { date: '2027-06-01', records: [] })).data.code, 'FUTURE_DATE');
  assert.equal((await bulk(ec.teacher.token, { date: '2026-08-15', records: [] })).data.code, 'DATE_OUTSIDE_YEAR');
  const foreign = await bulk(ec.teacher.token, { date: '2026-10-05', records: [{ enrollmentId: crypto.randomUUID(), status: 'ABSENT' }] });
  assert.equal(foreign.data.code, 'ENROLLMENTS_NOT_IN_COURSE');
  const minutes = await bulk(ec.teacher.token, { date: '2026-10-05', records: [{ enrollmentId: ec.anaEnrollment, status: 'ABSENT', minutesLate: 5 }] });
  assert.equal(minutes.data.code, 'MINUTES_LATE_NOT_ALLOWED');
  const session = await bulk(ec.teacher.token, { date: '2026-10-05', lessonSessionId: crypto.randomUUID(), records: [] });
  assert.equal(session.data.code, 'LESSON_SESSION_NOT_ALLOWED');
});

await check('solo el personal del curso registra o ve la hoja', async () => {
  assert.equal((await bulk(outsider, { date: '2026-10-05', records: [] })).status, 403);
  assert.equal((await call('GET', `/courses/${ec.course.id}/attendance?date=2026-10-05`, { token: outsider })).status, 403);
  assert.equal((await bulk(ec.ana.token, { date: '2026-10-05', records: [] })).status, 403, 'un estudiante no registra asistencia');
  assert.equal((await bulk(ec.director, { date: '2026-10-05', records: [{ enrollmentId: ec.anaEnrollment, status: 'ABSENT' }] })).status, 200);
});

await check('/auth/me lista los estudiantes vinculados: el propio estudiante y los hijos', async () => {
  const self = (await call('GET', '/auth/me', { token: ec.ana.token })).data.students;
  assert.deepEqual(self.map((s) => [s.firstName, s.isSelf, s.course]), [['Ana', true, '9.º EGB A']]);
  const mother = (await call('GET', '/auth/me', { token: ec.guardian.token })).data.students;
  assert.deepEqual(mother.map((s) => [s.studentId, s.isSelf]), [[ec.ana.student.studentId, false]]);
  assert.deepEqual((await call('GET', '/auth/me', { token: ec.teacher.token })).data.students, []);
});

await check('quién ve la asistencia de Ana: ella, su madre, su docente y el director', async () => {
  const path = `/students/${ec.ana.student.studentId}/attendance`;
  for (const token of [ec.ana.token, ec.guardian.token, ec.uncle.token, ec.teacher.token, ec.director]) {
    const r = await call('GET', path, { token });
    assert.equal(r.status, 200);
    assert.equal(r.data.summary.ABSENT, 1);
  }
  assert.equal((await call('GET', path, { token: ec.beto.token })).status, 403, 'un compañero no');
  assert.equal((await call('GET', path, { token: outsider })).status, 403, 'un docente de otro curso no');
  const mine = (await call('GET', path, { token: ec.ana.token })).data;
  assert.equal(mine.summary.rate, 0);
  assert.deepEqual(mine.incidents.map((i) => [i.date, i.status, i.justified]), [['2026-10-05', 'ABSENT', false]]);
});

const pdf = new TextEncoder().encode('%PDF-1.4\n% certificado médico de prueba\n%%EOF\n');
let certificate;
await check('subir certificado: se valida el contenido real, no la extensión', async () => {
  const fake = await upload(ec.guardian.token, new TextEncoder().encode('<script>alert(1)</script>'), 'certificado.pdf', 'application/pdf');
  assert.equal(fake.status, 415);
  assert.equal(fake.data.code, 'UNSUPPORTED_FILE_TYPE');
  const ok = await upload(ec.guardian.token, pdf, '../../certificado médico.pdf', 'text/plain');
  assert.equal(ok.status, 201, JSON.stringify(ok.data));
  certificate = ok.data;
  assert.equal(certificate.mimeType, 'application/pdf');
  assert.equal(certificate.fileName, 'certificado médico.pdf', 'se descarta la ruta del nombre');
});

let justification;
await check('la madre justifica; el tío sin autorización y terceros no pueden', async () => {
  const path = `/students/${ec.ana.student.studentId}/justifications`;
  const body = { fromDate: '2026-10-05', toDate: '2026-10-06', reason: 'Cita médica y reposo', attachmentId: certificate.id };
  assert.equal((await call('POST', path, { token: ec.uncle.token, body: { ...body, attachmentId: undefined } })).data.code, 'CANNOT_JUSTIFY');
  assert.equal((await call('POST', path, { token: ec.beto.token, body })).status, 403);
  assert.equal((await call('POST', path, { token: ec.teacher.token, body })).status, 403, 'el docente revisa, no envía');
  assert.equal((await call('POST', path, { token: ec.ana.token, body })).data.code, 'ATTACHMENT_NOT_FOUND', 'no se adjunta un archivo ajeno');
  assert.equal((await call('POST', path, { token: ec.guardian.token, body: { ...body, toDate: '2026-12-20' } })).data.code, 'RANGE_TOO_LONG');
  assert.equal((await call('POST', path, { token: ec.guardian.token, body: { ...body, fromDate: '2026-10-07' } })).data.code, 'INVALID_DATE_RANGE');

  const r = await call('POST', path, { token: ec.guardian.token, body });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  justification = r.data;
  assert.equal(justification.status, 'PENDING');
  assert.equal(justification.submittedBy, 'Madre, Gina');
  assert.equal(justification.attachment.fileName, 'certificado médico.pdf');
});

await check('bandeja de revisión y descarga del adjunto limitadas al personal del curso', async () => {
  const queue = await call('GET', '/justifications?status=PENDING', { token: ec.teacher.token });
  assert.ok(queue.data.data.some((j) => j.id === justification.id));
  const foreignQueue = await call('GET', '/justifications?status=PENDING', { token: outsider });
  assert.ok(!foreignQueue.data.data.some((j) => j.id === justification.id));
  assert.equal((await call('GET', '/justifications', { token: ec.guardian.token })).status, 403);

  const download = (token) => fetch(`${BASE}/files/${certificate.id}/download`, { headers: { authorization: `Bearer ${token}` } });
  const asTeacher = await download(ec.teacher.token);
  assert.equal(asTeacher.status, 200);
  assert.equal(asTeacher.headers.get('content-type'), 'application/pdf');
  assert.match(asTeacher.headers.get('content-disposition'), /^attachment;/);
  assert.deepEqual(new Uint8Array(await asTeacher.arrayBuffer()), pdf);
  assert.equal((await download(outsider)).status, 403);
  assert.equal((await download(ec.beto.token)).status, 403);
  assert.equal((await fetch(`${BASE}/files/${certificate.id}/download`)).status, 401);
});

await check('aprobar convierte la ausencia en justificada; no se revisa dos veces', async () => {
  const path = `/justifications/${justification.id}/review`;
  assert.equal((await call('PATCH', path, { token: outsider, body: { status: 'APPROVED' } })).status, 403);
  const r = await call('PATCH', path, { token: ec.teacher.token, body: { status: 'APPROVED', reviewNote: 'Certificado válido' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.attendanceUpdated, 1);
  assert.equal(r.data.reviewedBy, 'Docente, Tina');
  const after = await summaryOf(ec.ana.token, ec.ana);
  assert.equal(after.ABSENT, 0);
  assert.equal(after.JUSTIFIED, 1);
  assert.equal((await call('PATCH', path, { token: ec.teacher.token, body: { status: 'REJECTED' } })).data.code, 'ALREADY_REVIEWED');
});

await check('un justificativo aprobado de antemano cubre la ausencia que se registre después', async () => {
  // El rango 05–06 ya está aprobado; el día 06 aún no tenía asistencia.
  const r = await bulk(ec.teacher.token, { date: '2026-10-06', records: [{ enrollmentId: ec.anaEnrollment, status: 'ABSENT' }] });
  assert.deepEqual([r.data.summary.ABSENT, r.data.summary.JUSTIFIED], [0, 1]);
  const day7 = await bulk(ec.teacher.token, { date: '2026-10-07', records: [{ enrollmentId: ec.anaEnrollment, status: 'ABSENT' }] });
  assert.equal(day7.data.summary.ABSENT, 1, 'fuera del rango no se justifica sola');
});

await check('el estudiante justifica por sí mismo y un rechazo no cambia la asistencia', async () => {
  const own = await call('POST', `/students/${ec.ana.student.studentId}/justifications`, {
    token: ec.ana.token, body: { fromDate: '2026-10-07', toDate: '2026-10-07', reason: 'Trámite personal' },
  });
  assert.equal(own.status, 201);
  const rejected = await call('PATCH', `/justifications/${own.data.id}/review`, { token: ec.director, body: { status: 'REJECTED', reviewNote: 'Sin respaldo' } });
  assert.equal(rejected.data.attendanceUpdated, 0);
  assert.equal((await summaryOf(ec.ana.token, ec.ana)).ABSENT, 1);
  const history = await call('GET', `/students/${ec.ana.student.studentId}/justifications`, { token: ec.guardian.token });
  assert.deepEqual(history.data.map((j) => j.status).sort(), ['APPROVED', 'REJECTED']);
});

// ------------------------------------------------------------------- ITALIA
console.log('Italia · asistencia por hora de clase');
const it = await setup('director.it@demo.sge.test', {
  scheme: 'QUADRIMESTRI', start: '2026-09-14', end: '2027-06-10', gradeFilter: (g) => g.levelCode === 'SECONDARIA_I' && g.yearNumber === 2,
});
const itBulk = (token, body) => call('PUT', '/attendance/bulk', { token, body: { courseId: it.course.id, ...body } });
const sign = (token, body) => call('POST', `/course-subjects/${it.courseSubjectId}/lesson-sessions`, { token, body });

await check('sin clase firmada no se puede registrar asistencia', async () => {
  const r = await itBulk(it.teacher.token, { date: '2026-10-05', records: [] });
  assert.equal(r.data.code, 'LESSON_SESSION_REQUIRED');
});

let hour2;
let hour3;
await check('el docente firma la clase; solo él, una vez por hora y no en el futuro', async () => {
  const r = await sign(it.teacher.token, { date: '2026-10-05', hourIndex: 2, topic: 'Equazioni di primo grado', homeworkNote: 'Esercizi 4–9 pag. 112' });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  hour2 = r.data;
  assert.equal(hour2.signedById, it.teacher.id);
  assert.ok(hour2.signedAt);
  assert.equal((await sign(it.teacher.token, { date: '2026-10-05', hourIndex: 2 })).status, 409);
  assert.equal((await sign(it.director, { date: '2026-10-05', hourIndex: 4 })).status, 403, 'el director no firma por el docente');
  assert.equal((await sign(it.teacher.token, { date: '2027-05-05', hourIndex: 1 })).data.code, 'FUTURE_DATE');
  hour3 = (await sign(it.teacher.token, { date: '2026-10-05', hourIndex: 3 })).data;
});

await check('la asistencia se registra por hora: dos horas ausente son dos ausencias', async () => {
  const absent = [{ enrollmentId: it.anaEnrollment, status: 'ABSENT' }];
  const first = await itBulk(it.teacher.token, { date: '2026-10-05', lessonSessionId: hour2.id, records: absent });
  assert.equal(first.status, 200, JSON.stringify(first.data));
  await itBulk(it.teacher.token, { date: '2026-10-05', lessonSessionId: hour3.id, records: absent });
  await itBulk(it.teacher.token, { date: '2026-10-05', lessonSessionId: hour3.id, records: absent });

  const mine = (await call('GET', `/students/${it.ana.student.studentId}/attendance`, { token: it.guardian.token })).data;
  assert.equal(mine.summary.ABSENT, 2);
  assert.equal(mine.summary.total, 2);
  assert.deepEqual(mine.incidents.map((i) => [i.lesson.hourIndex, i.lesson.subject]), [[2, 'Matemática'], [3, 'Matemática']]);
  assert.equal((await itBulk(it.teacher.token, { date: '2026-10-06', lessonSessionId: hour2.id, records: [] })).data.code, 'DATE_MISMATCH');
});

await check('la hoja del día lista las clases firmadas y muestra la hora elegida', async () => {
  const day = (await call('GET', `/courses/${it.course.id}/attendance?date=2026-10-05`, { token: it.teacher.token })).data;
  assert.equal(day.mode, 'PER_LESSON');
  assert.deepEqual(day.lessonSessions.map((s) => [s.hourIndex, s.topic, s.signedBy]), [[2, 'Equazioni di primo grado', 'Docente, Tina'], [3, null, 'Docente, Tina']]);
  const sheet = (await call('GET', `/courses/${it.course.id}/attendance?date=2026-10-05&lessonSessionId=${hour2.id}`, { token: it.teacher.token })).data;
  assert.deepEqual(sheet.rows.map((row) => row.status), ['ABSENT', 'PRESENT']);
});

await check('el genitore justifica y se cubren las dos horas a la vez', async () => {
  const sent = await call('POST', `/students/${it.ana.student.studentId}/justifications`, {
    token: it.guardian.token, body: { fromDate: '2026-10-05', toDate: '2026-10-05', reason: 'Visita medica' },
  });
  assert.equal(sent.status, 201);
  const reviewed = await call('PATCH', `/justifications/${sent.data.id}/review`, { token: it.teacher.token, body: { status: 'APPROVED' } });
  assert.equal(reviewed.data.attendanceUpdated, 2);
  const ecTeacherTry = await call('PATCH', `/justifications/${sent.data.id}/review`, { token: ec.teacher.token, body: { status: 'REJECTED' } });
  assert.equal(ecTeacherTry.status, 404, 'otra institución ni siquiera lo ve');
});

summary();
