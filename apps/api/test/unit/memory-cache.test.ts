// Pruebas de la caché en memoria: caducidad, carga compartida, errores, invalidación y tamaño máximo.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MemoryCache } from '../../src/infrastructure/cache/memory-cache';

const counter = () => {
  let calls = 0;
  return { load: async () => ++calls, calls: () => calls };
};

test('devuelve lo guardado mientras no caduca y vuelve a cargar al caducar', async () => {
  const cache = new MemoryCache();
  const c = counter();
  assert.equal(await cache.getOrLoad('k', 40, c.load), 1);
  assert.equal(await cache.getOrLoad('k', 40, c.load), 1);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(await cache.getOrLoad('k', 40, c.load), 2);
  assert.deepEqual(cache.stats(), { entries: 1, hits: 1, misses: 2 });
});

test('las peticiones simultáneas comparten una sola carga', async () => {
  const cache = new MemoryCache();
  let calls = 0;
  const slow = () => new Promise<number>((r) => setTimeout(() => r(++calls), 20));
  const values = await Promise.all([1, 2, 3, 4, 5].map(() => cache.getOrLoad('k', 1000, slow)));
  assert.deepEqual(values, [1, 1, 1, 1, 1]);
  assert.equal(calls, 1);
});

test('si la carga falla no se guarda nada', async () => {
  const cache = new MemoryCache();
  await assert.rejects(cache.getOrLoad('k', 1000, async () => Promise.reject(new Error('base caída'))));
  assert.equal(await cache.getOrLoad('k', 1000, async () => 'ok'), 'ok');
});

test('invalidar por prefijo borra solo esa institución', async () => {
  const cache = new MemoryCache();
  const a = counter();
  const b = counter();
  await cache.getOrLoad('institution:A:profile', 1000, a.load);
  await cache.getOrLoad('institution:B:profile', 1000, b.load);
  cache.deletePrefix('institution:A:');
  await cache.getOrLoad('institution:A:profile', 1000, a.load);
  await cache.getOrLoad('institution:B:profile', 1000, b.load);
  assert.deepEqual([a.calls(), b.calls()], [2, 1]);
});

test('al superar el tamaño máximo descarta la entrada usada hace más tiempo', async () => {
  const cache = new MemoryCache(2);
  const loads: string[] = [];
  const load = (key: string) => async () => (loads.push(key), key);
  await cache.getOrLoad('a', 1000, load('a'));
  await cache.getOrLoad('b', 1000, load('b'));
  await cache.getOrLoad('a', 1000, load('a')); // "a" pasa a ser la más reciente
  await cache.getOrLoad('c', 1000, load('c')); // sale "b"
  await cache.getOrLoad('a', 1000, load('a'));
  await cache.getOrLoad('b', 1000, load('b'));
  assert.deepEqual(loads, ['a', 'b', 'c', 'b']);
});
