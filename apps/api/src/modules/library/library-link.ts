import { createHmac, timingSafeEqual } from 'node:crypto';
import { AppException } from '../../common/app.exception';
import { env } from '../../config/env';

/** Vigencia del enlace para leer un libro: el lector pide uno nuevo al abrirse. */
export const FILE_LINK_TTL_MS = 10 * 60 * 1000;

interface LinkPayload {
  r: string; // recurso
  u: string; // usuario que lo pidió
  e: number; // expira (ms desde epoch)
}

const sign = (data: string) => createHmac('sha256', `library-link:${env.jwtAccessSecret}`).update(data).digest('base64url');

/** Enlace firmado para leer un PDF en un iframe, donde no se puede enviar el token de acceso. */
export function signFileLink(resourceId: string, userId: string, expiresAt: Date): string {
  const data = Buffer.from(JSON.stringify({ r: resourceId, u: userId, e: expiresAt.getTime() } satisfies LinkPayload)).toString('base64url');
  return `${data}.${sign(data)}`;
}

export function verifyFileLink(token: string): { resourceId: string; userId: string } {
  const invalid = () => new AppException(401, 'INVALID_FILE_LINK', 'El enlace al libro no es válido o caducó. Vuelve a abrirlo.');
  const [data, signature] = token.split('.');
  if (!data || !signature) throw invalid();
  const expected = Buffer.from(sign(data));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) throw invalid();

  let payload: LinkPayload;
  try {
    payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as LinkPayload;
  } catch {
    throw invalid();
  }
  if (typeof payload.e !== 'number' || payload.e < Date.now()) throw invalid();
  return { resourceId: payload.r, userId: payload.u };
}
