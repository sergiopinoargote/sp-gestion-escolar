// Biblioteca: subida de libros y guías, visibilidad por rol y lectura con enlace firmado.
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, call, check, login, setupSchool, summary } from './helpers.mjs';

const pdf = (text) => new TextEncoder().encode(`%PDF-1.4\n% ${text}\n%%EOF\n`);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

async function uploadBook(token, bytes, name, type = 'application/pdf') {
  const form = new FormData();
  form.append('file', new Blob([bytes], { type }), name);
  const response = await fetch(`${BASE}/library/files`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form });
  return { status: response.status, data: await response.json() };
}

console.log('Biblioteca');
const ec = await setupSchool('director.ec@demo.sge.test', {
  scheme: 'TRIMESTRES', start: '2026-09-01', end: '2027-06-30', gradeFilter: (g) => g.levelCode === 'EGB' && g.yearNumber === 8,
});
const outsider = (await login('docente.ec@demo.sge.test')).data.accessToken;
const units = [
  { number: 1, title: 'Números enteros', startPage: 8, endPage: 35 },
  { number: 2, title: 'Fracciones', startPage: 36, endPage: 61 },
];
const asDirector = (method, path, body) => call(method, path, { token: ec.director, body });
const asTeacher = (method, path, body) => call(method, path, { token: ec.teacher.token, body });
const ids = (list) => list.map((r) => r.id);

let text;
let guide;
await check('la dirección sube el texto del estudiante para el grado y la materia', async () => {
  const file = await uploadBook(ec.director, pdf('texto'), 'Matemática 8.pdf');
  assert.equal(file.status, 201, JSON.stringify(file.data));
  const r = await asDirector('POST', '/library/resources', {
    kind: 'STUDENT_TEXT', title: 'Matemática 8.º EGB', publisher: 'Ministerio de Educación', fileId: file.data.id,
    gradeLevelId: ec.course.gradeLevel.id, subjectId: ec.subject.id, rightsConfirmed: true, pageCount: 200, units,
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  text = r.data;
  assert.deepEqual(text.units.map((u) => u.number), [1, 2]);
  assert.equal(text.canEdit, true);
});

await check('el docente sube una guía solo para su propia clase', async () => {
  const file = await uploadBook(ec.teacher.token, pdf('guía'), 'Guía docente.pdf');
  assert.equal(file.status, 201);
  const r = await asTeacher('POST', '/library/resources', {
    kind: 'TEACHER_GUIDE', title: 'Guía del docente', fileId: file.data.id, courseSubjectId: ec.courseSubjectId,
    rightsConfirmed: true, units: [],
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  guide = r.data;
  assert.equal(guide.subject.id, ec.subject.id, 'la materia se deriva de la clase');

  const other = await uploadBook(outsider, pdf('ajeno'), 'ajeno.pdf');
  const foreign = await call('POST', '/library/resources', {
    token: outsider,
    body: { kind: 'TEACHER_GUIDE', title: 'X', fileId: other.data.id, courseSubjectId: ec.courseSubjectId, rightsConfirmed: true, units: [] },
  });
  assert.equal(foreign.status, 403);
});

await check('validaciones: derechos, alcance, unidades, tipo de archivo y archivo ajeno', async () => {
  const file = await uploadBook(ec.director, pdf('otro'), 'otro.pdf');
  const base = { kind: 'STUDENT_TEXT', title: 'Otro', fileId: file.data.id, gradeLevelId: ec.course.gradeLevel.id, subjectId: ec.subject.id, rightsConfirmed: true, units: [] };
  const code = async (changes, token = ec.director) => (await call('POST', '/library/resources', { token, body: { ...base, ...changes } })).data.code;
  assert.equal(await code({ rightsConfirmed: false }), 'RIGHTS_NOT_CONFIRMED');
  assert.equal(await code({ gradeLevelId: undefined, subjectId: undefined }), 'LIBRARY_SCOPE_REQUIRED');
  assert.equal(await code({ units: [{ number: 1, title: 'Mal', startPage: 20, endPage: 10 }] }), 'INVALID_UNITS');
  assert.equal(await code({ units: [units[0], { ...units[1], number: 1 }] }), 'INVALID_UNITS');
  assert.equal(await code({ pageCount: 30, units }), 'INVALID_UNITS', 'la unidad pasa del final del libro');
  assert.equal(await code({ fileId: text.file.id }), 'FILE_NOT_AVAILABLE', 'el archivo ya es de otro recurso');
  assert.equal(await code({ courseSubjectId: ec.courseSubjectId }, ec.teacher.token), 'FILE_NOT_AVAILABLE', 'no lo subió el docente');
  assert.equal((await uploadBook(ec.director, png, 'foto.pdf', 'application/pdf')).status, 415);
  assert.equal((await uploadBook(ec.ana.token, pdf('x'), 'x.pdf')).status, 403, 'el estudiante no sube a la biblioteca');
});

await check('un libro que supera el límite se rechaza sin dejar archivos temporales', async () => {
  const big = new Uint8Array(1024 * 1024 + 10);
  big.set(pdf('grande'));
  const r = await uploadBook(ec.director, big, 'grande.pdf');
  assert.equal(r.status, 413);
  assert.equal(r.data.code, 'FILE_TOO_LARGE');
  const tmp = join(process.env.UPLOAD_DIR, 'tmp');
  assert.deepEqual(existsSync(tmp) ? readdirSync(tmp) : [], []);
});

await check('el estudiante y su representante ven el texto, pero nunca la guía', async () => {
  for (const token of [ec.ana.token, ec.guardian.token]) {
    const list = (await call('GET', '/library/resources', { token })).data;
    assert.ok(ids(list).includes(text.id));
    assert.ok(!ids(list).includes(guide.id));
    assert.equal((await call('GET', `/library/resources/${guide.id}`, { token })).status, 404);
    assert.equal((await call('POST', `/library/resources/${guide.id}/link`, { token })).status, 404);
  }
  const staff = (await asTeacher('GET', '/library/resources?kind=TEACHER_GUIDE')).data;
  assert.deepEqual(ids(staff), [guide.id]);
  assert.equal((await call('GET', `/library/resources/${guide.id}`, { token: outsider })).status, 404, 'docente de otra materia');
  const filtered = (await call('GET', `/library/resources?subjectId=${crypto.randomUUID()}`, { token: ec.ana.token })).data;
  assert.deepEqual(filtered, []);
});

await check('el libro se lee con un enlace firmado que admite rangos', async () => {
  const link = await call('POST', `/library/resources/${text.id}/link`, { token: ec.ana.token });
  assert.equal(link.status, 200, JSON.stringify(link.data));
  const url = new URL(link.data.url, BASE).toString();
  const full = await fetch(url);
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('content-type'), 'application/pdf');
  assert.match(full.headers.get('content-disposition') ?? '', /^inline/);
  const part = await fetch(url, { headers: { range: 'bytes=0-3' } });
  assert.equal(part.status, 206);
  assert.equal(await part.text(), '%PDF');

  const tampered = url.slice(0, -2) + (url.endsWith('AA') ? 'BB' : 'AA');
  const bad = await fetch(tampered);
  assert.equal(bad.status, 401);
  assert.equal((await bad.json()).code, 'INVALID_FILE_LINK');
});

await check('solo quien puede editar cambia unidades o archiva', async () => {
  assert.equal((await asTeacher('PATCH', `/library/resources/${text.id}`, { title: 'X' })).status, 403);
  const r = await asDirector('PATCH', `/library/resources/${text.id}`, { units: [units[0]] });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.units.length, 1);
  assert.equal((await asTeacher('PATCH', `/library/resources/${guide.id}`, { title: 'Guía 2026' })).data.title, 'Guía 2026');
});

await check('al archivar, el libro desaparece para el estudiante', async () => {
  const link = (await call('POST', `/library/resources/${text.id}/link`, { token: ec.ana.token })).data;
  assert.equal((await asDirector('DELETE', `/library/resources/${text.id}`)).status, 204);
  const list = (await call('GET', '/library/resources', { token: ec.ana.token })).data;
  assert.ok(!ids(list).includes(text.id));
  assert.equal((await fetch(new URL(link.url, BASE))).status, 404, 'un enlace emitido antes deja de servir');
});

summary();
