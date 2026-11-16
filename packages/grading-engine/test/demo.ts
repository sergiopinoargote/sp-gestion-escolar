// Demo ejecutable: npx tsx test/demo.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createGradingEngine } from '../src/engine';
import type { CountryGradingConfig, GradeEntry } from '../src/types';

const load = (code: string): CountryGradingConfig =>
  JSON.parse(readFileSync(join(__dirname, '..', 'configs', `${code}.json`), 'utf8'));

// ---------------------------------------------------------------- ECUADOR ---
const ec = createGradingEngine(load('ec'));

const matematicaT1: GradeEntry[] = [
  { categoryCode: 'INSUMOS', score: 8, maxScore: 10 },
  { categoryCode: 'INSUMOS', score: 7.5, maxScore: 10 },
  { categoryCode: 'INSUMOS', score: 9, maxScore: 10 },
  { categoryCode: 'INSUMOS', score: 18, maxScore: 20 }, // proyecto sobre 20 → 9.00
  { categoryCode: 'INSUMOS', score: null, maxScore: 10 }, // sin calificar: se ignora
  { categoryCode: 'SUMATIVA', score: 6, maxScore: 10 },
];

const ecT1 = ec.periodGrade(matematicaT1);
console.log('EC · Matemática · Trimestre 1 →', ecT1);
// Insumos 8.375 × 0.7 + Sumativa 6 × 0.3 = 7.6625 → se trunca a 7.66
assert.equal(ecT1.average, 7.66);
assert.equal(ecT1.qualitativeCode, 'AAR');
assert.equal(ecT1.passed, true);

// Solo insumos cargados: promedio provisional sobre lo disponible.
const ecParcial = ec.periodGrade(matematicaT1.filter((e) => e.categoryCode === 'INSUMOS'));
assert.equal(ecParcial.average, 8.37);
assert.equal(ecParcial.isPartial, true);

// Año: (7.66 + 6.20 + 5.90) / 3 = 6.5866 → 6.58 → va a supletorio.
const periodosEc = [{ average: 7.66 }, { average: 6.2 }, { average: 5.9 }];
const ecAnual = ec.finalGrade(periodosEc);
console.log('EC · Anual sin supletorio →', ecAnual);
assert.equal(ecAnual.average, 6.58);
assert.equal(ecAnual.status, 'SUPPLEMENTARY');

const ecConSupletorio = ec.finalGrade(periodosEc, 7.5);
console.log('EC · Anual con supletorio 7.5 →', ecConSupletorio);
assert.equal(ecConSupletorio.status, 'PASSED');
assert.equal(ecConSupletorio.finalScore, 7); // se registra la nota mínima

assert.equal(ec.finalGrade(periodosEc, 6.5).status, 'FAILED');
assert.equal(ec.finalGrade([{ average: 3 }, { average: 4 }, { average: 3.5 }]).status, 'FAILED'); // NAAR
assert.equal(ec.finalGrade([{ average: 8 }, { average: null }]).status, 'IN_PROGRESS');

// ------------------------------------------------------------------ ITALIA ---
const it = createGradingEngine(load('it'));

const matematicaQ1: GradeEntry[] = [
  { categoryCode: 'SCRITTO', score: 7, maxScore: 10 },
  { categoryCode: 'SCRITTO', score: 5.5, maxScore: 10 },
  { categoryCode: 'ORALE', score: 6, maxScore: 10 },
  { categoryCode: 'ORALE', score: 6.5, maxScore: 10 },
];

const itQ1 = it.periodGrade(matematicaQ1);
console.log('IT · Matematica · Primo Quadrimestre →', itQ1);
assert.equal(itQ1.average, 6.25);
assert.equal(itQ1.qualitativeCode, 'SUFFICIENTE');

// Scrutinio finale: (6.25 + 5.40) / 2 = 5.825 → voto intero 6.
const itAnual = it.finalGrade([{ average: 6.25 }, { average: 5.4 }]);
console.log('IT · Scrutinio finale →', itAnual);
assert.equal(itAnual.finalScore, 6);
assert.equal(itAnual.status, 'PASSED');

// Insufficienza → giudizio sospeso hasta el examen de recuperación.
const itSospeso = it.finalGrade([{ average: 4.5 }, { average: 5 }]);
assert.equal(itSospeso.finalScore, 5);
assert.equal(itSospeso.status, 'SUPPLEMENTARY');
assert.equal(it.finalGrade([{ average: 4.5 }, { average: 5 }], 6).status, 'PASSED');

// Promoción: la conducta por debajo de 6 reprueba el año aunque apruebe todo.
console.log('IT · Promoción con condotta 5 →', it.yearOutcome([itAnual], 5));
assert.deepEqual(it.yearOutcome([itAnual], 5), { status: 'FAILED', reasons: ['conduct_below_minimum'] });
assert.equal(it.yearOutcome([itAnual, itSospeso], 8).status, 'SUPPLEMENTARY');
assert.equal(it.yearOutcome([itAnual], 8).status, 'PASSED');
assert.equal(it.yearOutcome([itSospeso, itSospeso, itSospeso, itSospeso], 8).status, 'FAILED');

// ------------------------------------------- TERCER PAÍS: SOLO CONFIGURACIÓN ---
const tercero = createGradingEngine({
  countryCode: 'XX',
  strategy: 'weighted-categories',
  scale: { min: 0, max: 100, passing: 60, decimals: 1, rounding: 'HALF_UP' },
  qualitativeBands: [
    { code: 'A', label: 'Excelente', min: 90 },
    { code: 'B', label: 'Bueno', min: 75 },
    { code: 'C', label: 'Suficiente', min: 60 },
    { code: 'F', label: 'Insuficiente', min: 0 },
  ],
  categories: [
    { code: 'TRABAJOS', name: 'Trabajos', weight: 0.4 },
    { code: 'EXAMEN', name: 'Examen', weight: 0.6 },
  ],
  final: { periodAggregation: 'WEIGHTED', decimals: 0, rounding: 'HALF_UP' },
  promotion: {},
});

const xx = tercero.periodGrade([
  { categoryCode: 'TRABAJOS', score: 17, maxScore: 20 },
  { categoryCode: 'EXAMEN', score: 72, maxScore: 100 },
]);
console.log('XX · Periodo →', xx.average, xx.qualitativeCode);
assert.equal(xx.average, 77.2); // 85 × 0.4 + 72 × 0.6
assert.equal(xx.qualitativeCode, 'B');
assert.equal(tercero.finalGrade([{ average: 77.2, weight: 0.4 }, { average: 50, weight: 0.6 }]).status, 'PASSED'); // 60.88 → 61

// Una configuración mal formada se rechaza al cargar, no al calcular.
assert.throws(() => createGradingEngine({ ...load('ec'), strategy: 'no-existe' }), /estrategia desconocida/);

console.log('\n✔ Todas las comprobaciones pasaron');
