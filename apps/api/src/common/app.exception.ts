import { HttpException } from '@nestjs/common';

/** Error de negocio con código estable para el cliente (p. ej. PERIOD_CLOSED). */
export class AppException extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message, status);
  }
}
