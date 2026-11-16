import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppException } from '../app.exception';
import type { AuthenticatedRequest } from '../auth-user';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';

/** Guard global: comprueba los permisos declarados con @RequirePermissions(). */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[] | undefined>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const user = context.switchToHttp().getRequest<AuthenticatedRequest>().user;
    const missing = required.filter((permission) => !user?.permissions.includes(permission));
    if (missing.length > 0) {
      throw new AppException(403, 'FORBIDDEN', 'No tienes permiso para realizar esta acción.', { missing });
    }
    return true;
  }
}
