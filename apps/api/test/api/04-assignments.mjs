// Tareas, entregas, calificación con rúbrica y recálculo del promedio del periodo.
import assert from 'node:assert/strict';
import { BASE, call, check, login, mail, PASS, setupSchool, summary, upload } from './helpers.mjs';

const pdf = (text) => new TextEncoder().encode(`%PDF-1.4\n% ${text}\n%%EOF\n`);
const download = (token, fileId) => fetch(`${BASE}/files/${fileId}/download`, { headers: { authorization: `Bearer ${token}` } });

// ------------------------------------------------------------------ ECUADOR
console.log('Ecuador · tareas');
const ec = await setupSchool('director.ec@demo.sge.test', {
  scheme: 'TRIMESTRES', start: '2026-09-01', end: '2027-06-30', gradeFilter: (g) => g.levelCode === 'EGB' && g.yearNumber === 7,
});
const outsider = (await login('docente.ec@demo.sge.test')).data.accessToken;
const period = ec.year.periods[0];
const category = (codeName) => ec.year.gradeCategories.find((c) => c.code === codeName).id;
const base = `/course-subjects/${ec.courseSubjectId}/assignments`;
const asTeacher = (method, path, body) => call(method, path, { token: ec.teacher.token, body });
const submit = (student, assignmentId, body) => call('PUT', `/assignments/${assignmentId}/submission`, { token: student.token, body });
const listFor = async (token, student, status = '') =>
  (await call('GET', `/students/${student.student.studentId}/assignments${status}`, { token })).data;

const guide = (await upload(ec.teacher.token, pdf('guía del proyecto'), 'guia.pdf', 'application/pdf')).data;
const project = {
  periodId: period.id, categoryId: category('INSUMOS'), title: 'Proyecto: maqueta del sistema solar',
  instructions: 'En grupos de tres, construyan una maqueta a escala.', type: 'PROJECT', maxScore: 20,
  dueAt: '2027-03-20T23:59:00-05:00',
  rubric: [{ criterion: 'Precisión científica', maxPoints: 8 }, { criterion: 'Presentación oral', maxPoints: 6 }, { criterion: 'Creatividad', maxPoints: 6 }],
  attachments: [{ title: 'Guía del proyecto', fileId: guide.id }, { title: 'Video de referencia', url: 'https://example.org/sistema-solar' }],
};

let task;
await check('el docente crea la tarea como borrador, con rúbrica y material', async () => {
  const r = await asTeacher('POST', base, project);
  assert.equal(r.status, 201, JSON.stringify(r.data));
  task = r.data;
  assert.equal(task.publishedAt, null);
  assert.equal(task.gradable, true);
  assert.equal(task.category.code, 'INSUMOS');
  assert.deepEqual(task.attachments.map((a) => [a.title, a.file?.fileName ?? null, a.url]), [
    ['Guía del proyecto', 'guia.pdf', null], ['Video de referencia', null, 'https://example.org/sistema-solar'],
  ]);
});

await check('validaciones al crear: rúbrica, calificación, periodo, adjuntos y fecha', async () => {
  const bad = async (changes) => (await asTeacher('POST', base, { ...project, ...changes })).data.code;
  assert.equal(await bad({ maxScore: 25 }), 'INVALID_RUBRIC');
  assert.equal(await bad({ maxScore: undefined, rubric: undefined }), 'GRADING_INCOMPLETE');
  assert.equal(await bad({ periodId: crypto.randomUUID() }), 'INVALID_PERIOD');
  assert.equal(await bad({ categoryId: crypto.randomUUID() }), 'INVALID_CATEGORY');
  assert.equal(await bad({ attachments: [{ title: 'Sin nada' }] }), 'INVALID_ATTACHMENT');
  assert.equal(await bad({ attachments: [{ title: 'Ajeno', fileId: crypto.randomUUID() }] }), 'ATTACHMENT_NOT_FOUND');
  assert.equal(await bad({ dueAt: '2027-03-20' }), 'VALIDATION_ERROR', 'la fecha límite exige hora y zona');
  assert.equal(await bad({ attachments: [{ title: 'Script', url: 'javascript:alert(1)' }] }), 'VALIDATION_ERROR');
});

await check('solo el docente de la materia gestiona sus tareas', async () => {
  assert.equal((await call('POST', base, { token: outsider, body: project })).status, 403);
  assert.equal((await call('POST', base, { token: ec.ana.token, body: project })).status, 403);
  assert.equal((await call('PATCH', `/assignments/${task.id}`, { token: outsider, body: { title: 'x' } })).status, 403);
  assert.equal((await call('POST', `/assignments/${task.id}/publish`, { token: outsider })).status, 403);
});

await check('un borrador es invisible para estudiantes y representantes', async () => {
  assert.equal((await listFor(ec.ana.token, ec.ana)).length, 0);
  assert.equal((await call('GET', `/assignments/${task.id}`, { token: ec.ana.token })).status, 404);
  assert.equal((await submit(ec.ana, task.id, { textAnswer: 'hola', submit: true })).status, 404);
  assert.equal((await download(ec.ana.token, guide.id)).status, 403, 'tampoco su material');
});

await check('publicar la hace visible y bloquea la configuración de la nota', async () => {
  const r = await asTeacher('POST', `/assignments/${task.id}/publish`);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(r.data.publishedAt);
  assert.equal((await asTeacher('POST', `/assignments/${task.id}/publish`)).status, 409);
  assert.equal((await asTeacher('PATCH', `/assignments/${task.id}`, { maxScore: 10 })).data.code, 'LOCKED_AFTER_PUBLISH');
  assert.equal((await asTeacher('DELETE', `/assignments/${task.id}`)).data.code, 'ALREADY_PUBLISHED');
  const renamed = await asTeacher('PATCH', `/assignments/${task.id}`, { title: 'Proyecto: sistema solar', allowLate: true });
  assert.equal(renamed.data.title, 'Proyecto: sistema solar');
  assert.equal(renamed.data.attachments.length, 2, 'editar el título no borra el material');
});

await check('estudiante y representante ven la tarea pendiente con su material', async () => {
  for (const token of [ec.ana.token, ec.guardian.token]) {
    const list = await listFor(token, ec.ana, '?status=pending');
    assert.deepEqual(list.map((a) => [a.title, a.state, a.overdue, a.submission]), [['Proyecto: sistema solar', 'pending', false, null]]);
    assert.equal(list[0].subject, 'Matemática');
    assert.equal((await download(token, guide.id)).status, 200);
  }
  assert.equal((await call('GET', `/students/${ec.ana.student.studentId}/assignments`, { token: ec.beto.token })).status, 403);
  assert.equal((await download(outsider, guide.id)).status, 403);
});

let work;
let submission;
await check('el estudiante guarda un borrador y luego entrega con archivo', async () => {
  assert.equal((await submit(ec.ana, task.id, { submit: true })).data.code, 'EMPTY_SUBMISSION');
  work = (await upload(ec.ana.token, pdf('informe de Ana'), 'informe.pdf', 'application/pdf')).data;
  assert.equal((await submit(ec.beto, task.id, { fileIds: [work.id], submit: true })).data.code, 'FILES_NOT_FOUND', 'no se entrega un archivo ajeno');

  const draft = await submit(ec.ana, task.id, { textAnswer: 'Borrador del informe', fileIds: [work.id], submit: false });
  assert.equal(draft.status, 200, JSON.stringify(draft.data));
  assert.equal(draft.data.status, 'DRAFT');
  assert.equal((await download(ec.teacher.token, work.id)).status, 403, 'el docente no ve borradores');

  const sent = await submit(ec.ana, task.id, { textAnswer: 'Adjunto el informe y las fotos.', submit: true });
  assert.equal(sent.data.status, 'SUBMITTED');
  assert.equal(sent.data.isLate, false);
  assert.deepEqual(sent.data.files.map((f) => f.fileName), ['informe.pdf'], 'conserva los archivos del borrador');
  submission = sent.data;
  const mine = await call('GET', `/assignments/${task.id}`, { token: ec.ana.token });
  assert.equal(mine.data.submission.status, 'SUBMITTED');
});

await check('el docente ve las entregas del curso y abre sus archivos; otros no', async () => {
  const r = await asTeacher('GET', `/assignments/${task.id}/submissions`);
  assert.deepEqual(r.data.rows.map((row) => [row.student, row.submission?.status ?? null]), [['Alfa, Ana', 'SUBMITTED'], ['Beta, Beto', null]]);
  assert.equal((await download(ec.teacher.token, work.id)).status, 200);
  assert.equal((await download(ec.guardian.token, work.id)).status, 200, 'la madre ve lo que entregó su hija');
  assert.equal((await download(ec.beto.token, work.id)).status, 403);
  assert.equal((await download(outsider, work.id)).status, 403);
  assert.equal((await call('GET', `/assignments/${task.id}/submissions`, { token: outsider })).status, 403);
  assert.equal((await call('GET', `/assignments/${task.id}/submissions`, { token: ec.ana.token })).status, 403);
});

const gradePath = () => `/submissions/${submission.id}/grade`;
await check('calificar valida el puntaje y la rúbrica', async () => {
  const bad = async (body) => (await asTeacher('PATCH', gradePath(), body)).data.code;
  assert.equal(await bad({ score: 21 }), 'SCORE_OUT_OF_RANGE');
  assert.equal(await bad({}), 'SCORE_REQUIRED');
  assert.equal(await bad({ rubricScores: [{ criterion: 'Creatividad', points: 5 }] }), 'RUBRIC_MISMATCH');
  const scores = (creativity) => [
    { criterion: 'Precisión científica', points: 6 }, { criterion: 'Presentación oral', points: 6 }, { criterion: 'Creatividad', points: creativity },
  ];
  assert.equal(await bad({ rubricScores: scores(7) }), 'SCORE_OUT_OF_RANGE');
  assert.equal(await bad({ score: 10, rubricScores: scores(5) }), 'RUBRIC_MISMATCH');
  assert.equal((await call('PATCH', gradePath(), { token: outsider, body: { score: 20 } })).status, 403);
  assert.equal((await call('PATCH', gradePath(), { token: ec.ana.token, body: { score: 20 } })).status, 403);
});

await check('calificar con rúbrica: 17/20 → 8,50 y promedio provisional del trimestre', async () => {
  const r = await asTeacher('PATCH', gradePath(), {
    feedback: 'Muy buena exposición. Revisar la escala de las órbitas.',
    rubricScores: [{ criterion: 'Precisión científica', points: 6 }, { criterion: 'Presentación oral', points: 6 }, { criterion: 'Creatividad', points: 5 }],
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.grade, { score: 17, maxScore: 20, normalized: 8.5 });
  assert.deepEqual(r.data.periodGrade, { average: 8.5, qualitativeCode: 'AAR', isPartial: true });

  const [mine] = await listFor(ec.guardian.token, ec.ana, '?status=graded');
  assert.equal(mine.submission.score, 17);
  assert.match(mine.submission.feedback, /escala de las órbitas/);
  assert.equal((await submit(ec.ana, task.id, { textAnswer: 'otra versión', submit: true })).data.code, 'ALREADY_GRADED');
});

await check('la evaluación sumativa completa el promedio: 8,50 × 0,7 + 6 × 0,3 = 7,75', async () => {
  const exam = (await asTeacher('POST', base, {
    periodId: period.id, categoryId: category('SUMATIVA'), title: 'Evaluación trimestral', instructions: 'Resuelve y sube tu hoja.',
    type: 'EXAM', maxScore: 10, dueAt: '2027-04-10T12:00:00-05:00',
  })).data;
  await asTeacher('POST', `/assignments/${exam.id}/publish`);
  const sent = await submit(ec.ana, exam.id, { textAnswer: 'Mis respuestas', submit: true });
  const r = await asTeacher('PATCH', `/submissions/${sent.data.id}/grade`, { score: 6 });
  assert.deepEqual(r.data.periodGrade, { average: 7.75, qualitativeCode: 'AAR', isPartial: false });

  const regraded = await asTeacher('PATCH', gradePath(), { score: 20 });
  assert.deepEqual(regraded.data.periodGrade, { average: 8.8, qualitativeCode: 'AAR', isPartial: false }, 'recalificar actualiza el promedio');
  assert.equal((await asTeacher('GET', base)).data.find((a) => a.id === task.id).graded, 1);
});

await check('devolver para corregir permite reenviar', async () => {
  const sent = await submit(ec.beto, task.id, { textAnswer: 'Primera versión', submit: true });
  const returned = await asTeacher('PATCH', `/submissions/${sent.data.id}/return`, { feedback: 'Falta la bibliografía.' });
  assert.equal(returned.data.status, 'RETURNED');
  assert.equal((await asTeacher('PATCH', `/submissions/${sent.data.id}/grade`, { score: 10 })).data.code, 'NOT_SUBMITTED');
  const [pending] = await listFor(ec.beto.token, ec.beto, '?status=pending');
  assert.equal(pending.submission.feedback, 'Falta la bibliografía.');
  const again = await submit(ec.beto, task.id, { textAnswer: 'Versión con bibliografía', submit: true });
  assert.equal(again.data.status, 'SUBMITTED');
  assert.equal((await call('PATCH', `/submissions/${sent.data.id}/grade`, { token: ec.director, body: { score: 14 } })).status, 200, 'el director también puede calificar');
});

await check('plazo vencido: se rechaza, salvo que la tarea admita entregas tardías', async () => {
  const past = { periodId: period.id, title: 'Lectura', instructions: 'Resumen del capítulo 2.', dueAt: '2026-10-01T23:59:00-05:00' };
  const strict = (await asTeacher('POST', base, past)).data;
  const lenient = (await asTeacher('POST', base, { ...past, title: 'Lectura (con prórroga)', allowLate: true })).data;
  assert.equal(strict.gradable, false);
  await asTeacher('POST', `/assignments/${strict.id}/publish`);
  await asTeacher('POST', `/assignments/${lenient.id}/publish`);

  assert.equal((await submit(ec.ana, strict.id, { textAnswer: 'Tarde', submit: true })).data.code, 'DEADLINE_PASSED');
  const late = await submit(ec.ana, lenient.id, { textAnswer: 'Tarde, pero admitida', submit: true });
  assert.equal(late.data.status, 'SUBMITTED');
  assert.equal(late.data.isLate, true);
  assert.equal((await asTeacher('PATCH', `/submissions/${late.data.id}/grade`, { score: 5 })).data.code, 'NOT_GRADABLE');
  const overdue = (await listFor(ec.ana.token, ec.ana, '?status=pending')).find((a) => a.id === strict.id);
  assert.equal(overdue.overdue, true);
});

await check('un estudiante de otro curso no ve ni entrega la tarea', async () => {
  const created = await call('POST', '/users', {
    token: ec.director, body: { role: 'STUDENT', email: mail('externo'), firstName: 'Otto', lastName: 'Externo', password: PASS },
  });
  const other = (await login(created.data.email, PASS)).data.accessToken;
  assert.equal((await call('GET', `/assignments/${task.id}`, { token: other })).status, 404);
  assert.equal((await call('PUT', `/assignments/${task.id}/submission`, { token: other, body: { textAnswer: 'x', submit: true } })).status, 404);
  assert.equal((await download(other, guide.id)).status, 403);
});

// ------------------------------------------------------------------- ITALIA
console.log('Italia · mismas tareas, otra fórmula');
const it = await setupSchool('director.it@demo.sge.test', {
  scheme: 'QUADRIMESTRI', start: '2026-09-14', end: '2027-06-10', gradeFilter: (g) => g.levelCode === 'SECONDARIA_I' && g.yearNumber === 3,
});

await check('media aritmética: scritto 7 y orale 5,5 → 6,25 Sufficiente; otra escuela no accede', async () => {
  const itBase = `/course-subjects/${it.courseSubjectId}/assignments`;
  const itCategory = (codeName) => it.year.gradeCategories.find((c) => c.code === codeName).id;
  let last;
  for (const [codeName, title, score] of [['SCRITTO', 'Verifica scritta', 7], ['ORALE', 'Interrogazione', 5.5]]) {
    const created = await call('POST', itBase, {
      token: it.teacher.token,
      body: { periodId: it.year.periods[0].id, categoryId: itCategory(codeName), title, instructions: 'Svolgi gli esercizi.', maxScore: 10, dueAt: '2027-03-01T13:00:00+01:00' },
    });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    await call('POST', `/assignments/${created.data.id}/publish`, { token: it.teacher.token });
    const sent = await call('PUT', `/assignments/${created.data.id}/submission`, { token: it.ana.token, body: { textAnswer: 'Risposte', submit: true } });
    last = await call('PATCH', `/submissions/${sent.data.id}/grade`, { token: it.teacher.token, body: { score } });
    assert.equal(last.status, 200, JSON.stringify(last.data));
    assert.equal((await call('PATCH', `/submissions/${sent.data.id}/grade`, { token: ec.teacher.token, body: { score: 10 } })).status, 404);
  }
  assert.deepEqual(last.data.periodGrade, { average: 6.25, qualitativeCode: 'SUFFICIENTE', isPartial: false });
  assert.equal((await call('GET', `/assignments/${task.id}`, { token: it.teacher.token })).status, 404);
});

summary();
