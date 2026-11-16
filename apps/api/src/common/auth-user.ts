import type { Request } from 'express';

/** Identidad extraída del token de acceso. */
export interface AuthUser {
  id: string;
  institutionId: string;
  roles: string[];
  permissions: string[];
}

export type AuthenticatedRequest = Request & { user?: AuthUser };
