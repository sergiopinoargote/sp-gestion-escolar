import { Injectable } from '@nestjs/common';

interface Entry {
  value: Promise<unknown>;
  expiresAt: number;
}

/**
 * Caché en memoria del proceso para datos de referencia que casi nunca cambian (perfil del país,
 * motor de calificaciones, catálogo de países). No se usa para datos que cambian con el trabajo diario
 * (notas, asistencia, entregas, usuarios, permisos): esos siempre se leen de la base.
 *
 * - Cada entrada caduca a los `ttlMs`, aunque nadie la invalide: es la red de seguridad si la base
 *   se cambia por fuera de la API (seed, SQL a mano).
 * - Las peticiones simultáneas por la misma clave comparten una sola carga (no hay estampida).
 * - Si la carga falla, no se guarda nada: el siguiente intento vuelve a la base.
 * - Tamaño acotado: al pasar de `maxEntries` se descarta la entrada usada hace más tiempo.
 *
 * Con varias instancias de la API, cada una tiene su copia: para invalidar en todas a la vez hace falta
 * un canal compartido (Redis pub/sub), ver docs/cache.md.
 */
@Injectable()
export class MemoryCache {
  private readonly entries = new Map<string, Entry>();
  private hits = 0;
  private misses = 0;

  constructor(private readonly maxEntries = 5000) {}

  async getOrLoad<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const cached = this.entries.get(key);
    if (cached && cached.expiresAt > now) {
      this.hits += 1;
      // Reinsertar la mueve al final: el Map queda ordenado de menos a más reciente.
      this.entries.delete(key);
      this.entries.set(key, cached);
      return cached.value as Promise<T>;
    }

    this.misses += 1;
    const value = load();
    const entry = { value, expiresAt: now + ttlMs };
    this.entries.set(key, entry);
    this.evict();
    try {
      return await value;
    } catch (error) {
      if (this.entries.get(key) === entry) this.entries.delete(key);
      throw error;
    }
  }

  delete(key: string): void {
    this.entries.delete(key);
  }

  /** Borra todas las claves que empiezan por `prefix` (p. ej. todo lo de una institución). */
  deletePrefix(prefix: string): void {
    for (const key of this.entries.keys()) if (key.startsWith(prefix)) this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
  }

  stats() {
    return { entries: this.entries.size, hits: this.hits, misses: this.misses };
  }

  private evict(): void {
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value as string;
      this.entries.delete(oldest);
    }
  }
}
