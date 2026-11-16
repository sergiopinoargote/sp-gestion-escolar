import { existsSync } from 'node:fs';
import { join } from 'node:path';

// dist/config/env.js → apps/api/.env. Las variables ya definidas tienen prioridad.
const envFile = join(__dirname, '..', '..', '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Falta la variable de entorno ${name} (ver .env.example).`);
  return value;
}

const jwtSecret = required('JWT_ACCESS_SECRET');
if (jwtSecret.length < 32) throw new Error('JWT_ACCESS_SECRET debe tener al menos 32 caracteres.');

export const env = {
  databaseUrl: required('DATABASE_URL'),
  port: Number(process.env.PORT ?? 3000),
  isProduction: process.env.NODE_ENV === 'production',
  jwtAccessSecret: jwtSecret,
  accessTokenTtlSeconds: 15 * 60,
  refreshTokenTtlDays: 30,
  uploadDir: process.env.UPLOAD_DIR ?? join(__dirname, '..', '..', 'uploads'),
  maxUploadBytes: 10 * 1024 * 1024,
  /** Libros y guías de la biblioteca (solo PDF). */
  maxLibraryUploadBytes: Number(process.env.LIBRARY_MAX_UPLOAD_BYTES ?? 200 * 1024 * 1024),
};
