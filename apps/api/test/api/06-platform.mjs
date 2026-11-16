// Administración de la plataforma, contraseñas asignadas por la dirección y consulta de conducta.
import assert from 'node:assert/strict';
import { ADMIN, call, check, login, mail, PASS, setupSchool, summary } from './helpers.mjs';

assert.ok(ADMIN.email && ADMIN.password, 'Define SUPER_ADMIN_EMAIL y SUPER_ADMIN_PASSWORD en apps/api/.env');
const admin = await login(ADMIN.email, ADMIN.password);
const adminToken = admin.data.accessToken;
const director = (await login('director.ec@demo.sge.test')).data.accessToken;

console.log('Plataforma');

await check('el administrador entra a su panel; nadie más tiene el permiso', async () => {
  assert.equal(admin.status, 200, JSON.stringify(admin.data));
  assert.deepEqual(admin.data.user.roles, ['SUPER_ADMIN']);
  assert.ok(admin.data.user.permissions.includes('platform:manage'));
  const me = (await call('GET', '/auth/me', { token: adminToken })).data;
  assert.deepEqual([me.platform.isAdmin, me.platform.managing], [true, false]);
  assert.equal((await call('GET', '/platform/institutions', { token: director })).status, 403, 'un director no');
  const directorMe = (await call('GET', '/auth/me', { token: director })).data;
  assert.equal(directorMe.platform.isAdmin, false);
});

await check('lista las instituciones sin mostrar la interna de la plataforma', async () => {
  const list = (await call('GET', '/platform/institutions', { token: adminToken })).data;
  const names = list.map((i) => i.name);
  assert.ok(names.includes('Unidad Educativa Demo') && names.includes('Istituto Comprensivo Demo'));
  assert.ok(!names.some((n) => n.includes('Plataforma')));
  const ec = list.find((i) => i.name === 'Unidad Educativa Demo');
  assert.equal(ec.countryCode, 'EC');
  assert.deepEqual(ec.directors.map((d) => d.email), ['director.ec@demo.sge.test']);
});

let created;
await check('crear institución con su director, que ya puede iniciar sesión', async () => {
  const body = {
    name: `Liceo Nuevo ${Date.now()}`, countryCode: 'IT', city: 'Milano',
    director: { firstName: 'Anna', lastName: 'Conti', email: mail('dirigente'), password: PASS },
  };
  const r = await call('POST', '/platform/institutions', { token: adminToken, body });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  created = r.data;
  assert.equal(created.countryCode, 'IT');
  const session = await login(mail('dirigente'), PASS);
  assert.equal(session.status, 200);
  assert.equal(session.data.user.institution.id, created.id);
  assert.equal(session.data.user.institution.locale, 'it-IT');
  assert.equal((await call('POST', '/platform/institutions', { token: adminToken, body: { ...body, countryCode: 'FR' } })).status, 400);
  assert.equal((await call('POST', '/platform/institutions', { token: director, body })).status, 403);
});

let managing;
await check('entrar a una institución: actúa con permisos de dirección y la sesión lo recuerda', async () => {
  const r = await call('POST', `/platform/institutions/${created.id}/enter`, { token: adminToken, cookie: admin.cookie });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  managing = r;
  assert.equal(r.data.user.institution.id, created.id);
  const me = (await call('GET', '/auth/me', { token: r.data.accessToken })).data;
  assert.equal(me.platform.managing, true);
  assert.equal(me.country.countryCode, 'IT');

  const year = await call('POST', '/academic-years', {
    token: r.data.accessToken, body: { name: '2026-2027', startDate: '2026-09-14', endDate: '2027-06-10', isCurrent: true },
  });
  assert.equal(year.status, 201, 'puede configurar la institución');
  const users = (await call('GET', '/users', { token: r.data.accessToken })).data.data;
  assert.deepEqual(users.map((u) => u.email), [mail('dirigente')], 've solo los usuarios de esa institución');

  const refreshed = await call('POST', '/auth/refresh', { cookie: r.cookie });
  assert.equal(refreshed.data.user.institution.id, created.id, 'al renovar la sesión sigue en la misma institución');
  assert.equal((await call('POST', '/auth/refresh', { cookie: admin.cookie })).status, 401, 'la sesión anterior quedó cerrada');
  managing = refreshed;
});

await check('volver al panel de plataforma', async () => {
  const r = await call('POST', '/platform/leave', { token: managing.data.accessToken, cookie: managing.cookie });
  assert.equal(r.status, 200);
  const me = (await call('GET', '/auth/me', { token: r.data.accessToken })).data;
  assert.equal(me.platform.managing, false);
  const missing = await call('POST', `/platform/institutions/${crypto.randomUUID()}/enter`, { token: r.data.accessToken, cookie: r.cookie });
  assert.equal(missing.status, 404);
});

console.log('Ajustes para las pantallas de gestión');

await check('la dirección asigna contraseña a una cuenta invitada y la activa', async () => {
  const invited = (await call('POST', '/users', { token: director, body: { role: 'TEACHER', email: mail('invitado'), firstName: 'Ivo', lastName: 'Invitado' } })).data;
  assert.equal(invited.status, 'INVITED');
  const blocked = await call('PATCH', `/users/${invited.id}`, { token: director, body: { status: 'ACTIVE' } });
  assert.equal(blocked.data.code, 'ACCOUNT_NOT_ACTIVATED');
  assert.equal((await call('PATCH', `/users/${invited.id}`, { token: director, body: { password: 'corta' } })).status, 400);
  const activated = await call('PATCH', `/users/${invited.id}`, { token: director, body: { password: PASS } });
  assert.equal(activated.data.status, 'ACTIVE');
  const session = await login(invited.email, PASS);
  assert.equal(session.status, 200);

  await call('PATCH', `/users/${invited.id}`, { token: director, body: { password: `${PASS}-2` } });
  assert.equal((await call('POST', '/auth/refresh', { cookie: session.cookie })).status, 401, 'cambiar la contraseña cierra sus sesiones');
});

await check('consulta de conducta: nómina con lo registrado y si se puede editar', async () => {
  const s = await setupSchool('director.ec@demo.sge.test', {
    scheme: 'TRIMESTRES', start: '2026-09-01', end: '2027-06-30', gradeFilter: (g) => g.levelCode === 'EGB' && g.yearNumber === 5,
  });
  const periodId = s.year.periods[0].id;
  await call('PUT', `/courses/${s.course.id}/conduct-grades`, {
    token: s.director, body: { periodId, items: [{ enrollmentId: s.anaEnrollment, qualitativeCode: 'A', comment: 'Ejemplar' }] },
  });
  const asDirector = (await call('GET', `/courses/${s.course.id}/conduct-grades?periodId=${periodId}`, { token: s.director })).data;
  assert.equal(asDirector.canEdit, true);
  assert.deepEqual(asDirector.rows.map((r) => [r.student, r.qualitativeCode]), [['Alfa, Ana', 'A'], ['Beta, Beto', null]]);
  const asTeacher = (await call('GET', `/courses/${s.course.id}/conduct-grades?periodId=${periodId}`, { token: s.teacher.token })).data;
  assert.equal(asTeacher.canEdit, false, 'el docente de una materia la ve, pero no es tutor');
  const outsider = (await login('docente.ec@demo.sge.test')).data.accessToken;
  assert.equal((await call('GET', `/courses/${s.course.id}/conduct-grades?periodId=${periodId}`, { token: outsider })).status, 403);
});

summary();
