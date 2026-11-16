import { SetMetadata } from '@nestjs/common';
import type { PermissionKey } from '../permissions';

export const PERMISSIONS_KEY = 'permissions';
/** Exige que el usuario tenga todos los permisos indicados. */
export const RequirePermissions = (...permissions: PermissionKey[]) => SetMetadata(PERMISSIONS_KEY, permissions);
