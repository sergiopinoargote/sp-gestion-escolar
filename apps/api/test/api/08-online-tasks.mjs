// Tareas en línea: preguntas, respuestas en la página, autocalificación y corrección por pregunta.
import assert from 'node:assert/strict';
import { BASE, call, check, setupSchool, stamp, summary } from './helpers.mjs';

const pdf = (text) => new TextEncoder().encode(`%PDF-1.4\n% ${text}\n%%EOF\n`);
async function book(token, body) {
  const form = new FormData();
  form.append('file', new Blob([pdf(body.title)], { type: 'application/pdf' }), 'libro.pdf');
  const file = await (await fetch(`${BASE}/library/files`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form })).json();
  const r = await call('POST', '/library/resources', { token, body: { kind: 'STUDENT_TEXT', rightsConfirmed: true, units: [], fileId: file.id, ...body } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data;
}

console.log('Tareas en línea');
const ec = await setupSchool('director.ec@demo.sge.test', {
  scheme: 'TRIMESTRES', start: '2026-09-01', end: '2027-06-30', gradeFilter: (g) => g.levelCode === 'EGB' && g.yearNumber === 9,
});
const period = ec.year.periods[0];
const insumos = ec.year.gradeCategories.find((c) => c.code === 'INSUMOS').id;
const base = `/course-subjects/${ec.courseSubjectId}/assignments`;
const asTeacher = (method, path, body) => call(method, path, { token: ec.teacher.token, body });
const gradeLevelId = ec.course.gradeLevel.id;

const text = await book(ec.director, { title: 'Matemática 9', gradeLevelId, subjectId: ec.subject.id });
const other = (await call('POST', '/subjects', { token: ec.director, body: { code: `Q${String(stamp).slice(-7)}`, name: 'Química' } })).data;
const foreign = await book(ec.director, { title: 'Química 9', gradeLevelId, subjectId: other.id });

const questions = [
  { kind: 'MULTIPLE_CHOICE', prompt: '¿Cuánto es −3 + 5?', options: ['−8', '−2', '2', '8'], correct: 2, points: 4, resourceId: text.id, pageFrom: 12, pageTo: 13 },
  { kind: 'TRUE_FALSE', prompt: 'Todo número natural es entero.', correct: true, points: 2 },
  { kind: 'TEXT', prompt: 'Explica con tus palabras qué es el valor absoluto.', points: 4 },
];
const draft = {
  periodId: period.id, categoryId: insumos, title: 'Números enteros en línea', instructions: 'Responde las tres preguntas.',
  dueAt: '2027-03-20T23:59:00-05:00', questions,
};

let task;
await check('el docente crea una tarea con preguntas; el puntaje máximo es la suma', async () => {
  const r = await asTeacher('POST', base, draft);
  assert.equal(r.status, 201, JSON.stringify(r.data));
  task = r.data;
  assert.equal(task.maxScore, 10);
  assert.deepEqual(task.questions.map((q) => [q.kind, q.points, q.correct]), [['MULTIPLE_CHOICE', 4, 2], ['TRUE_FALSE', 2, true], ['TEXT', 4, null]]);
  assert.deepEqual(task.questions[0].resource, { id: text.id, title: 'Matemática 9' });
});

await check('validaciones de preguntas', async () => {
  const code = async (changes) => (await asTeacher('POST', base, { ...draft, ...changes })).data.code;
  assert.equal(await code({ questions: [{ ...questions[0], options: ['solo una'], correct: 0 }] }), 'INVALID_QUESTION');
  assert.equal(await code({ questions: [{ ...questions[0], correct: 9 }] }), 'INVALID_QUESTION');
  assert.equal(await code({ questions: [{ ...questions[1], correct: 1 }] }), 'INVALID_QUESTION');
  assert.equal(await code({ questions: [{ ...questions[2], correct: true }] }), 'INVALID_QUESTION');
  assert.equal(await code({ maxScore: 12 }), 'INVALID_MAX_SCORE');
  assert.equal(await code({ maxScore: 10, rubric: [{ criterion: 'Todo', maxPoints: 10 }] }), 'QUESTIONS_WITH_RUBRIC');
  assert.equal(await code({ questions: [{ ...questions[0], resourceId: foreign.id }] }), 'INVALID_RESOURCE_REF');
  assert.equal(await code({ questions: [{ ...questions[0], pageFrom: 20, pageTo: 10 }] }), 'INVALID_RESOURCE_REF');
});

await check('tras publicar, las preguntas no se cambian', async () => {
  assert.equal((await asTeacher('POST', `/assignments/${task.id}/publish`)).status, 200);
  const r = await asTeacher('PATCH', `/assignments/${task.id}`, { questions });
  assert.equal(r.status, 409);
  assert.equal(r.data.code, 'QUESTIONS_LOCKED');
  assert.equal((await asTeacher('PATCH', `/assignments/${task.id}`, { title: 'Enteros (en línea)' })).status, 200);
});

const [mc, tf, written] = task.questions;
await check('el estudiante ve las preguntas sin las respuestas correctas', async () => {
  const r = await call('GET', `/assignments/${task.id}`, { token: ec.ana.token });
  assert.equal(r.status, 200);
  assert.equal(r.data.questions.length, 3);
  assert.ok(r.data.questions.every((q) => !('correct' in q)));
  assert.deepEqual(r.data.questions[0].options, ['−8', '−2', '2', '8']);
});

await check('guarda borrador, luego entrega; las objetivas se puntúan solas', async () => {
  const save = (body) => call('PUT', `/assignments/${task.id}/submission`, { token: ec.ana.token, body });
  const d = await save({ submit: false, answers: [{ questionId: mc.id, choice: 2 }] });
  assert.equal(d.status, 200, JSON.stringify(d.data));
  assert.equal(d.data.status, 'DRAFT');
  assert.equal(d.data.answers.find((a) => a.questionId === mc.id).autoPoints, null, 'en borrador no se puntúa');

  assert.equal((await save({ submit: true, answers: [{ questionId: crypto.randomUUID(), choice: 1 }] })).data.code, 'INVALID_ANSWER');
  assert.equal((await save({ submit: true, answers: [{ questionId: tf.id, choice: 1 }] })).data.code, 'INVALID_ANSWER');

  const s = await save({ submit: true, answers: [{ questionId: tf.id, value: true }, { questionId: written.id, text: 'La distancia al cero.' }] });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  assert.equal(s.data.status, 'SUBMITTED');
  const points = Object.fromEntries(s.data.answers.map((a) => [a.questionId, a.autoPoints]));
  assert.deepEqual([points[mc.id], points[tf.id], points[written.id]], [4, 2, null], 'el borrador anterior se conserva');
});

await check('el docente corrige pregunta por pregunta y la nota llega al libro', async () => {
  const sub = (await asTeacher('GET', `/assignments/${task.id}/submissions`)).data.rows.find((r) => r.studentId === ec.ana.student.studentId).submission;
  assert.equal(sub.answers.find((a) => a.questionId === written.id).answer.text, 'La distancia al cero.');
  const grade = (body) => asTeacher('PATCH', `/submissions/${sub.id}/grade`, body);
  assert.equal((await grade({ questionScores: [] })).data.code, 'QUESTION_SCORES_REQUIRED');
  assert.equal((await grade({ score: 8 })).data.code, 'USE_QUESTION_SCORES');
  assert.equal((await grade({ questionScores: [{ questionId: written.id, points: 5 }] })).data.code, 'SCORE_OUT_OF_RANGE');
  const r = await grade({ questionScores: [{ questionId: written.id, points: 3, comment: 'Falta un ejemplo.' }], feedback: 'Buen trabajo' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.grade.score, 9);
  assert.ok(r.data.periodGrade);
});

await check('ya calificada, el estudiante ve las correctas, sus puntos y el comentario', async () => {
  const r = (await call('GET', `/assignments/${task.id}`, { token: ec.ana.token })).data;
  assert.equal(r.submission.status, 'GRADED');
  assert.equal(r.submission.score, 9);
  assert.equal(r.questions[0].correct, 2);
  const answer = r.submission.answers.find((a) => a.questionId === written.id);
  assert.deepEqual([answer.teacherPoints, answer.comment], [3, 'Falta un ejemplo.']);
});

await check('una tarea solo con preguntas automáticas se califica sola al entregar', async () => {
  const quiz = (await asTeacher('POST', base, { ...draft, title: 'Quiz', questions: questions.slice(0, 2) })).data;
  await asTeacher('POST', `/assignments/${quiz.id}/publish`);
  const [q1, q2] = quiz.questions;
  const r = await call('PUT', `/assignments/${quiz.id}/submission`, {
    token: ec.beto.token, body: { submit: true, answers: [{ questionId: q1.id, choice: 2 }, { questionId: q2.id, value: false }] },
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.status, 'GRADED');
  const seen = (await call('GET', `/assignments/${quiz.id}`, { token: ec.beto.token })).data;
  assert.equal(seen.submission.score, 4);
  assert.equal(seen.questions[1].correct, true);
});

await check('una tarea sin preguntas sigue funcionando como antes', async () => {
  const plain = (await asTeacher('POST', base, { ...draft, title: 'Ensayo', questions: undefined, maxScore: 10 })).data;
  assert.deepEqual(plain.questions, []);
  await asTeacher('POST', `/assignments/${plain.id}/publish`);
  const r = await call('PUT', `/assignments/${plain.id}/submission`, { token: ec.ana.token, body: { submit: true, textAnswer: 'Mi ensayo' } });
  assert.equal(r.status, 200);
  assert.equal(r.data.status, 'SUBMITTED');
});

summary();
