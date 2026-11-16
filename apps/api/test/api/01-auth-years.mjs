// Autenticación, permisos, perfiles de país y años lectivos.
import assert from 'node:assert/strict';
import { BASE, call, check, login, summary } from './helpers.mjs';

const yearName = `SMOKE-${Date.now()}`;

console.log(`Probando ${BASE}`);

await check('health responde con la base de datos conectada', async () => {
  const r = await call('GET', '/health');
  assert.equal(r.status, 200);
  assert.equal(r.data.database, 'ok');
});

await check('rutas protegidas rechazan peticiones sin token', async () => {
  const r = await call('GET', '/academic-years');
  assert.equal(r.status, 401);
  assert.equal(r.data.code, 'UNAUTHORIZED');
});

await check('un token manipulado se rechaza', async () => {
  const r = await call('GET', '/auth/me', { token: 'eyJhbGciOiJIUzI1NiJ9.e30.firma-falsa' });
  assert.equal(r.status, 401);
  assert.equal(r.data.code, 'TOKEN_INVALID');
});

await check('login con contraseña incorrecta o correo inexistente da el mismo error', async () => {
  const wrong = await login('director.ec@demo.sge.test', 'no-es-la-clave');
  const unknown = await login('nadie@demo.sge.test', 'no-es-la-clave');
  assert.equal(wrong.status, 401);
  assert.deepEqual(wrong.data, unknown.data);
});

await check('login valida el cuerpo y rechaza campos desconocidos', async () => {
  const r = await call('POST', '/auth/login', { body: { email: 'no-es-correo', password: 'x', admin: true } });
  assert.equal(r.status, 400);
  assert.equal(r.data.code, 'VALIDATION_ERROR');
});

const ec = await login('director.ec@demo.sge.test');
await check('login del director (Ecuador) devuelve token y cookie httpOnly', async () => {
  assert.equal(ec.status, 200);
  assert.ok(ec.data.accessToken);
  assert.equal(ec.data.refreshToken, undefined, 'el refresh token no debe ir en el cuerpo');
  assert.match(ec.rawCookie, /HttpOnly/i);
  assert.deepEqual(ec.data.user.roles, ['DIRECTOR']);
  assert.equal(ec.data.user.institution.countryCode, 'EC');
});
const ecToken = ec.data.accessToken;

await check('/auth/me entrega el perfil de país de Ecuador', async () => {
  const r = await call('GET', '/auth/me', { token: ecToken });
  assert.equal(r.status, 200);
  assert.equal(r.data.country.attendanceMode, 'DAILY');
  assert.equal(r.data.country.grading.scale.passing, 7);
  assert.equal(r.data.country.labels.section, 'Paralelo');
});

await check('/country-configs lista Ecuador e Italia con sus esquemas', async () => {
  const r = await call('GET', '/country-configs', { token: ecToken });
  assert.deepEqual(r.data.map((c) => c.countryCode), ['EC', 'IT']);
  assert.ok(r.data[0].periodSchemes.QUIMESTRES);
  assert.ok(r.data[1].periodSchemes.TRIMESTRE_PENTAMESTRE);
});

let ecYear;
await check('Ecuador: crear año lectivo genera 3 trimestres y categorías 70/30', async () => {
  const r = await call('POST', '/academic-years', {
    token: ecToken,
    body: { name: yearName, startDate: '2026-09-01', endDate: '2027-06-30', isCurrent: true },
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  ecYear = r.data;
  assert.equal(ecYear.periodScheme, 'TRIMESTRES');
  assert.deepEqual(ecYear.periods.map((p) => p.name), ['Primer Trimestre', 'Segundo Trimestre', 'Tercer Trimestre']);
  assert.equal(ecYear.periods[0].startDate, '2026-09-01');
  assert.equal(ecYear.periods[2].endDate, '2027-06-30');
  for (let i = 1; i < 3; i += 1) {
    const previousEnd = new Date(ecYear.periods[i - 1].endDate).getTime();
    assert.equal(new Date(ecYear.periods[i].startDate).getTime() - previousEnd, 86_400_000, 'periodos contiguos');
  }
  assert.deepEqual(
    ecYear.gradeCategories.map((c) => [c.code, c.kind, c.weight]),
    [['INSUMOS', 'FORMATIVE', 0.7], ['SUMATIVA', 'SUMMATIVE', 0.3]],
  );
});

await check('nombre de año lectivo duplicado → 409', async () => {
  const r = await call('POST', '/academic-years', {
    token: ecToken,
    body: { name: yearName, startDate: '2026-09-01', endDate: '2027-06-30' },
  });
  assert.equal(r.status, 409);
  assert.equal(r.data.code, 'DUPLICATE');
});

await check('Ecuador no acepta un esquema italiano → 422', async () => {
  const r = await call('POST', '/academic-years', {
    token: ecToken,
    body: { name: `${yearName}-x`, periodScheme: 'QUADRIMESTRI', startDate: '2026-09-01', endDate: '2027-06-30' },
  });
  assert.equal(r.status, 422);
  assert.equal(r.data.code, 'INVALID_PERIOD_SCHEME');
});

await check('fechas imposibles, invertidas o periodos solapados → 422', async () => {
  const base = { name: `${yearName}-y`, periodScheme: 'QUIMESTRES' };
  const impossible = await call('POST', '/academic-years', {
    token: ecToken,
    body: { ...base, startDate: '2026-02-31', endDate: '2027-06-30' },
  });
  assert.equal(impossible.data.code, 'INVALID_DATE');
  const inverted = await call('POST', '/academic-years', {
    token: ecToken,
    body: { ...base, startDate: '2027-06-30', endDate: '2026-09-01' },
  });
  assert.equal(inverted.data.code, 'INVALID_DATE_RANGE');
  const overlapping = await call('POST', '/academic-years', {
    token: ecToken,
    body: {
      ...base,
      startDate: '2026-09-01',
      endDate: '2027-06-30',
      periods: [
        { order: 1, startDate: '2026-09-01', endDate: '2027-02-10' },
        { order: 2, startDate: '2027-02-01', endDate: '2027-06-30' },
      ],
    },
  });
  assert.equal(overlapping.status, 422);
  assert.equal(overlapping.data.code, 'INVALID_PERIODS');
});

const teacher = await login('docente.ec@demo.sge.test');
await check('un docente puede consultar pero no crear años lectivos → 403', async () => {
  const list = await call('GET', '/academic-years', { token: teacher.data.accessToken });
  assert.equal(list.status, 200);
  const create = await call('POST', '/academic-years', {
    token: teacher.data.accessToken,
    body: { name: `${yearName}-z`, startDate: '2026-09-01', endDate: '2027-06-30' },
  });
  assert.equal(create.status, 403);
  assert.deepEqual(create.data.details.missing, ['academic:manage']);
});

const it = await login('director.it@demo.sge.test');
const itToken = it.data.accessToken;
let itYear;
await check('Italia: mismo endpoint genera Trimestre + Pentamestre y categorías sin peso', async () => {
  const me = await call('GET', '/auth/me', { token: itToken });
  assert.equal(me.data.country.attendanceMode, 'PER_LESSON');
  assert.equal(me.data.country.grading.scale.passing, 6);

  const r = await call('POST', '/academic-years', {
    token: itToken,
    body: { name: yearName, periodScheme: 'TRIMESTRE_PENTAMESTRE', startDate: '2026-09-14', endDate: '2027-06-10' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  itYear = r.data;
  assert.deepEqual(itYear.periods.map((p) => p.name), ['Trimestre', 'Pentamestre']);
  const days = (p) => (new Date(p.endDate) - new Date(p.startDate)) / 86_400_000 + 1;
  assert.ok(days(itYear.periods[0]) < days(itYear.periods[1]), 'el trimestre es más corto que el pentamestre');
  assert.deepEqual(itYear.gradeCategories.map((c) => [c.code, c.weight]), [['SCRITTO', null], ['ORALE', null], ['PRATICO', null]]);
});

await check('aislamiento entre instituciones: Italia no ve ni borra el año de Ecuador', async () => {
  const list = await call('GET', '/academic-years', { token: itToken });
  assert.ok(!list.data.some((y) => y.id === ecYear.id));
  assert.equal((await call('GET', `/academic-years/${ecYear.id}`, { token: itToken })).status, 404);
  assert.equal((await call('DELETE', `/academic-years/${ecYear.id}`, { token: itToken })).status, 404);
  assert.equal((await call('GET', `/academic-years/${ecYear.id}`, { token: ecToken })).status, 200);
});

await check('refresh rota el token; reutilizar el anterior cierra la sesión', async () => {
  const rotated = await call('POST', '/auth/refresh', { cookie: ec.cookie });
  assert.equal(rotated.status, 200);
  assert.ok(rotated.data.accessToken);
  assert.notEqual(rotated.cookie, ec.cookie);

  const reused = await call('POST', '/auth/refresh', { cookie: ec.cookie });
  assert.equal(reused.status, 401);
  const afterReuse = await call('POST', '/auth/refresh', { cookie: rotated.cookie });
  assert.equal(afterReuse.status, 401, 'la reutilización revoca también el token nuevo');
});

await check('logout revoca el refresh token', async () => {
  assert.equal((await call('POST', '/auth/logout', { cookie: it.cookie })).status, 204);
  assert.equal((await call('POST', '/auth/refresh', { cookie: it.cookie })).status, 401);
});

await check('limpieza: se eliminan los años creados por la prueba', async () => {
  assert.equal((await call('DELETE', `/academic-years/${ecYear.id}`, { token: ecToken })).status, 204);
  assert.equal((await call('DELETE', `/academic-years/${itYear.id}`, { token: itToken })).status, 204);
  assert.equal((await call('GET', `/academic-years/${ecYear.id}`, { token: ecToken })).status, 404);
});

summary();
