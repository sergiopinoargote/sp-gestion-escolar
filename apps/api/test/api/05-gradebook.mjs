// Libro de calificaciones, cierre de periodos, nota anual, recuperación, conducta y boletín.
import assert from 'node:assert/strict';
import { call, check, login, setupSchool, summary } from './helpers.mjs';

/** Atajos sobre una escuela montada con setupSchool. */
function school(s) {
  const category = (code) => s.year.gradeCategories.find((c) => c.code === code).id;
  const teacher = (method, path, body) => call(method, path, { token: s.teacher.token, body });
  const director = (method, path, body) => call(method, path, { token: s.director, body });
  async function column(periodIndex, categoryCode, title) {
    const period = s.year.periods[periodIndex];
    const r = await teacher('POST', `/course-subjects/${s.courseSubjectId}/grade-items`, {
      periodId: period.id, categoryId: category(categoryCode), title, maxScore: 10, date: period.startDate,
    });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    return r.data;
  }
  async function grade(item, scores) {
    const r = await teacher('PUT', `/grade-items/${item.id}/grades`, {
      grades: Object.entries(scores).map(([enrollmentId, score]) => ({ enrollmentId, score })),
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    return r.data;
  }
  const view = async (periodIndex, token = s.teacher.token) =>
    call('GET', `/course-subjects/${s.courseSubjectId}/gradebook?periodId=${s.year.periods[periodIndex].id}`, { token });
  const close = (periodIndex, token = s.director) => call('POST', `/academic-periods/${s.year.periods[periodIndex].id}/close`, { token });
  const report = (token, student = s.ana) => call('GET', `/students/${student.student.studentId}/report`, { token });
  return { category, teacher, director, column, grade, view, close, report };
}

// ------------------------------------------------------------------ ECUADOR
console.log('Ecuador · trimestres, supletorio y conducta cualitativa');
const ec = await setupSchool('director.ec@demo.sge.test', {
  scheme: 'TRIMESTRES', start: '2026-09-01', end: '2027-06-30', gradeFilter: (g) => g.levelCode === 'EGB' && g.yearNumber === 6,
});
const e = school(ec);
const outsider = (await login('docente.ec@demo.sge.test')).data.accessToken;
const ANA = ec.anaEnrollment;
const BETO = ec.betoEnrollment;

let t1Insumo;
await check('columnas manuales y notas masivas: 8 × 0,7 + 6 × 0,3 = 7,40', async () => {
  t1Insumo = await e.column(0, 'INSUMOS', 'Lección oral');
  const partial = await e.grade(t1Insumo, { [ANA]: 8, [BETO]: 9 });
  assert.deepEqual(partial.periodGrades.find((g) => g.enrollmentId === ANA), {
    enrollmentId: ANA, average: 8, qualitativeCode: 'AAR', isPartial: true,
  });
  const t1Sumativa = await e.column(0, 'SUMATIVA', 'Examen del trimestre');
  const full = await e.grade(t1Sumativa, { [ANA]: 6, [BETO]: 9 });
  assert.equal(full.periodGrades.find((g) => g.enrollmentId === ANA).average, 7.4);
});

await check('validaciones de notas: tope, matrícula ajena, duplicados y permisos', async () => {
  const path = `/grade-items/${t1Insumo.id}/grades`;
  const send = (grades, token = ec.teacher.token) => call('PUT', path, { token, body: { grades } });
  assert.equal((await send([{ enrollmentId: ANA, score: 11 }])).data.code, 'SCORE_OUT_OF_RANGE');
  assert.equal((await send([{ enrollmentId: crypto.randomUUID(), score: 5 }])).data.code, 'ENROLLMENTS_NOT_IN_COURSE');
  assert.equal((await send([{ enrollmentId: ANA, score: 5 }, { enrollmentId: ANA, score: 6 }])).data.code, 'DUPLICATE_RECORD');
  assert.equal((await send([{ enrollmentId: ANA, score: 5 }], outsider)).status, 403);
  assert.equal((await send([{ enrollmentId: ANA, score: 5 }], ec.ana.token)).status, 403);
  const badColumn = await e.teacher('POST', `/course-subjects/${ec.courseSubjectId}/grade-items`, {
    periodId: ec.year.periods[0].id, categoryId: crypto.randomUUID(), title: 'x', maxScore: 10, date: '2026-09-10',
  });
  assert.equal(badColumn.data.code, 'INVALID_CATEGORY');
});

await check('exonerar a un estudiante saca la columna de su promedio', async () => {
  const extra = await e.column(0, 'INSUMOS', 'Trabajo de campo');
  const r = await e.teacher('PUT', `/grade-items/${extra.id}/grades`, {
    grades: [{ enrollmentId: ANA, score: 2 }, { enrollmentId: BETO, isExempt: true, comment: 'Certificado médico' }],
  });
  assert.equal(r.data.periodGrades.find((g) => g.enrollmentId === BETO).average, 9, 'Beto no pierde nada');
  assert.equal(r.data.periodGrades.find((g) => g.enrollmentId === ANA).average, 5.3, 'a Ana el 2 sí le cuenta');
  assert.equal((await e.teacher('DELETE', `/grade-items/${extra.id}`)).status, 204);
  const back = (await e.view(0)).data.rows.find((row) => row.enrollmentId === ANA);
  assert.equal(back.result.average, 7.4, 'al borrar la columna el promedio vuelve a 7,40');
});

await check('vista del libro: matriz estudiantes × columnas con desglose', async () => {
  const r = await e.view(0);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.columns.map((c) => [c.title, c.categoryCode]), [['Lección oral', 'INSUMOS'], ['Examen del trimestre', 'SUMATIVA']]);
  const ana = r.data.rows.find((row) => row.enrollmentId === ANA);
  assert.deepEqual(Object.values(ana.scores), [8, 6]);
  assert.deepEqual(ana.result.breakdown.map((b) => [b.categoryCode, b.average, b.weight]), [['INSUMOS', 8, 0.7], ['SUMATIVA', 6, 0.3]]);
  assert.equal((await e.view(0, outsider)).status, 403);
  assert.equal((await e.view(0, ec.ana.token)).status, 403, 'el estudiante consulta su boletín, no el libro del curso');
});

await check('cerrar periodos: solo el director y en orden', async () => {
  assert.equal((await e.close(0, ec.teacher.token)).status, 403);
  assert.equal((await e.close(1)).data.code, 'PREVIOUS_PERIOD_OPEN');
  const r = await e.close(0);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.periodGrades, { total: 2, withoutAverage: 0, partial: 0 });
  assert.equal(r.data.yearComplete, false);
  assert.equal((await e.close(0)).data.code, 'ALREADY_CLOSED');
});

await check('un periodo cerrado congela notas, columnas, tareas y asistencia', async () => {
  assert.equal((await e.teacher('PUT', `/grade-items/${t1Insumo.id}/grades`, { grades: [{ enrollmentId: ANA, score: 10 }] })).data.code, 'PERIOD_CLOSED');
  assert.equal((await e.teacher('PATCH', `/grade-items/${t1Insumo.id}`, { weight: 2 })).data.code, 'PERIOD_CLOSED');
  const newColumn = await e.teacher('POST', `/course-subjects/${ec.courseSubjectId}/grade-items`, {
    periodId: ec.year.periods[0].id, categoryId: e.category('INSUMOS'), title: 'Tarde', maxScore: 10, date: '2026-09-10',
  });
  assert.equal(newColumn.data.code, 'PERIOD_CLOSED');
  const task = await e.teacher('POST', `/course-subjects/${ec.courseSubjectId}/assignments`, {
    periodId: ec.year.periods[0].id, title: 'Tarde', instructions: 'x', dueAt: '2026-12-01T12:00:00-05:00',
  });
  assert.equal(task.data.code, 'PERIOD_CLOSED');
  const attendance = await call('PUT', '/attendance/bulk', { token: ec.teacher.token, body: { courseId: ec.course.id, date: '2026-09-15', records: [] } });
  assert.equal(attendance.data.code, 'PERIOD_CLOSED');
  const ana = (await e.view(0)).data.rows.find((row) => row.enrollmentId === ANA);
  assert.equal(ana.result.locked, true);
});

await check('conducta cualitativa: el formato lo decide el país; solo tutor o director', async () => {
  const path = `/courses/${ec.course.id}/conduct-grades`;
  const send = (items, token = ec.director) => call('PUT', path, { token, body: { periodId: ec.year.periods[2].id, items } });
  assert.equal((await send([{ enrollmentId: ANA, score: 8 }])).data.code, 'CONDUCT_FORMAT');
  assert.equal((await send([{ enrollmentId: ANA, qualitativeCode: 'Z' }])).data.code, 'INVALID_CONDUCT_CODE');
  assert.equal((await send([{ enrollmentId: ANA, qualitativeCode: 'b' }], ec.teacher.token)).status, 403, 'el docente no es tutor del curso');
  const r = await send([{ enrollmentId: ANA, qualitativeCode: 'b', comment: 'Participa, a veces se distrae' }]);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const closed = await call('PUT', path, { token: ec.director, body: { periodId: ec.year.periods[0].id, items: [{ enrollmentId: ANA, qualitativeCode: 'A' }] } });
  assert.equal(closed.data.code, 'PERIOD_CLOSED');
});

await check('trimestres 2 y 3: (7,40 + 6,70 + 5,70) / 3 = 6,60 → supletorio', async () => {
  for (const [index, insumo, sumativa] of [[1, 7, 6], [2, 6, 5]]) {
    await e.grade(await e.column(index, 'INSUMOS', `Insumo T${index + 1}`), { [ANA]: insumo, [BETO]: 9 });
    await e.grade(await e.column(index, 'SUMATIVA', `Examen T${index + 1}`), { [ANA]: sumativa, [BETO]: 9 });
  }
  const finalsBefore = (await e.teacher('GET', `/course-subjects/${ec.courseSubjectId}/final-grades`)).data;
  assert.ok(finalsBefore.every((f) => f.status === 'IN_PROGRESS'), 'sin cerrar el año no hay nota anual');

  const midYear = (await e.report(ec.guardian.token)).data;
  assert.deepEqual(midYear.subjects[0].periods.map((p) => [p.average, p.locked]), [[7.4, true], [6.7, false], [5.7, false]]);
  assert.equal(midYear.overall.status, 'IN_PROGRESS');

  assert.equal((await e.close(1)).status, 200);
  const last = await e.close(2);
  assert.equal(last.data.yearComplete, true);

  const finals = (await e.teacher('GET', `/course-subjects/${ec.courseSubjectId}/final-grades`)).data;
  assert.deepEqual(finals.map((f) => [f.student, f.average, f.qualitativeCode, f.status]), [
    ['Alfa, Ana', 6.6, 'PAAR', 'SUPPLEMENTARY'],
    ['Beta, Beto', 9, 'DAR', 'PASSED'],
  ]);
});

await check('examen supletorio: con 7,50 aprueba y se registra 7,00', async () => {
  const finals = (await e.teacher('GET', `/course-subjects/${ec.courseSubjectId}/final-grades`)).data;
  const ana = finals.find((f) => f.enrollmentId === ANA);
  const beto = finals.find((f) => f.enrollmentId === BETO);
  const set = (final, score, token = ec.teacher.token) => call('PUT', `/final-grades/${final.id}/supplementary`, { token, body: { score } });

  assert.equal((await set(beto, 8)).data.code, 'NOT_IN_SUPPLEMENTARY');
  assert.equal((await set(ana, 8, outsider)).status, 403);
  const failed = await set(ana, 6.5);
  assert.equal(failed.data.status, 'FAILED');
  const passed = await set(ana, 7.5);
  assert.equal(passed.status, 200, JSON.stringify(passed.data));
  assert.deepEqual([passed.data.finalScore, passed.data.qualitativeCode, passed.data.status], [7, 'AAR', 'PASSED']);
  assert.equal((await set(ana, 11)).data.code, 'SCORE_OUT_OF_RANGE');
});

await check('boletín final: notas, supletorio, asistencia y estado del año', async () => {
  const r = await e.report(ec.ana.token);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const report = r.data;
  assert.equal(report.student.name, 'Ana Alfa');
  assert.equal(report.scale.passing, 7);
  const [math] = report.subjects;
  assert.equal(math.subject, 'Matemática');
  assert.deepEqual(math.periods.map((p) => [p.name, p.average, p.qualitativeCode, p.locked]), [
    ['Primer Trimestre', 7.4, 'AAR', true], ['Segundo Trimestre', 6.7, 'PAAR', true], ['Tercer Trimestre', 5.7, 'PAAR', true],
  ]);
  assert.deepEqual(math.final, { average: 6.6, supplementaryScore: 7.5, finalScore: 7, qualitativeCode: 'AAR', status: 'PASSED' });
  assert.deepEqual(report.overall, { average: 7, status: 'PASSED', reasons: [] });
  assert.deepEqual(report.conduct.map((c) => c.qualitativeCode), [null, null, 'B'], 'conducta cualitativa, sin efecto en la promoción');

  assert.equal((await e.report(ec.guardian.token)).status, 200, 'su madre también lo ve');
  assert.equal((await e.report(ec.beto.token)).status, 403, 'un compañero no');
  assert.equal((await e.report(outsider)).status, 403, 'un docente de otro curso no');
});

// ------------------------------------------------------------------- ITALIA
console.log('Italia · quadrimestri, voto proposto y condotta');
const it = await setupSchool('director.it@demo.sge.test', {
  scheme: 'QUADRIMESTRI', start: '2026-09-14', end: '2027-06-10', gradeFilter: (g) => g.levelCode === 'SECONDARIA_I' && g.yearNumber === 1,
});
const i = school(it);

await check('voto proposto: el docente sube 5,50 a 6 con motivo; sin motivo no se acepta', async () => {
  await i.grade(await i.column(0, 'SCRITTO', 'Verifica'), { [it.anaEnrollment]: 5, [it.betoEnrollment]: 8 });
  await i.grade(await i.column(0, 'ORALE', 'Interrogazione'), { [it.anaEnrollment]: 6, [it.betoEnrollment]: 8 });
  const row = (await i.view(0)).data.rows.find((r) => r.enrollmentId === it.anaEnrollment);
  assert.equal(row.result.average, 5.5);
  assert.equal(row.result.qualitativeCode, 'INSUFFICIENTE');

  const path = `/period-grades/${row.result.periodGradeId}/override`;
  assert.equal((await i.teacher('PATCH', path, { score: 6 })).data.code, 'REASON_REQUIRED');
  assert.equal((await i.teacher('PATCH', path, { score: 11, reason: 'x' })).data.code, 'SCORE_OUT_OF_RANGE');
  assert.equal((await call('PATCH', path, { token: ec.teacher.token, body: { score: 6, reason: 'x' } })).status, 404);
  const r = await i.teacher('PATCH', path, { score: 6, reason: 'Progressi costanti nel quadrimestre' });
  assert.deepEqual([r.data.average, r.data.effective, r.data.qualitativeCode], [5.5, 6, 'SUFFICIENTE']);

  assert.equal((await i.close(0)).status, 200);
  assert.equal((await i.teacher('PATCH', path, { score: 7, reason: 'x' })).data.code, 'PERIOD_CLOSED');
});

await check('condotta numérica en 1–10; un código cualitativo se rechaza', async () => {
  const path = `/courses/${it.course.id}/conduct-grades`;
  const periodId = it.year.periods[1].id;
  const send = (items) => i.director('PUT', path, { periodId, items });
  assert.equal((await send([{ enrollmentId: it.anaEnrollment, qualitativeCode: 'B' }])).data.code, 'CONDUCT_FORMAT');
  assert.equal((await send([{ enrollmentId: it.anaEnrollment, score: 11 }])).data.code, 'SCORE_OUT_OF_RANGE');
  const r = await send([{ enrollmentId: it.anaEnrollment, score: 5, comment: 'Note disciplinari ripetute' }, { enrollmentId: it.betoEnrollment, score: 9 }]);
  assert.equal(r.status, 200, JSON.stringify(r.data));
});

await check('scrutinio finale: la nota propuesta cuenta en el voto anual', async () => {
  await i.grade(await i.column(1, 'SCRITTO', 'Verifica Q2'), { [it.anaEnrollment]: 5, [it.betoEnrollment]: 8 });
  await i.grade(await i.column(1, 'ORALE', 'Interrogazione Q2'), { [it.anaEnrollment]: 5, [it.betoEnrollment]: 8 });
  assert.equal((await i.close(1)).data.yearComplete, true);

  const finals = (await i.teacher('GET', `/course-subjects/${it.courseSubjectId}/final-grades`)).data;
  // Con el 6 propuesto: (6 + 5) / 2 = 5,5 → 6. Sin él habría sido (5,5 + 5) / 2 = 5,25 → 5.
  assert.deepEqual(finals.map((f) => [f.student, f.finalScore, f.status]), [['Alfa, Ana', 6, 'PASSED'], ['Beta, Beto', 8, 'PASSED']]);
});

await check('con condotta 5 la pagella reprueba el año aunque apruebe las materias', async () => {
  const ana = (await i.report(it.guardian.token)).data;
  assert.deepEqual(ana.conduct.map((c) => [c.period, c.score]), [['Primo Quadrimestre', null], ['Secondo Quadrimestre', 5]]);
  assert.equal(ana.subjects[0].final.status, 'PASSED');
  assert.deepEqual(ana.overall, { average: 6, status: 'FAILED', reasons: ['conduct_below_minimum'] });
  assert.equal(ana.subjects[0].periods[0].average, 6, 'el boletín muestra la nota propuesta');

  const beto = (await i.report(it.beto.token, it.beto)).data;
  assert.equal(beto.overall.status, 'PASSED');
  assert.equal((await i.report(ec.director)).status, 404, 'otra institución no lo encuentra');
});

summary();
