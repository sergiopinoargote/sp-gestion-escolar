// Catálogo de permisos y su reparto por rol. El seed lo vuelca a la base de
// datos; el token de acceso lleva los permisos efectivos del usuario.

export const PERMISSIONS = {
  'institution:manage': 'Configurar la institución',
  'users:manage': 'Crear y editar usuarios',
  'academic:manage': 'Gestionar años lectivos, cursos, materias y carga horaria',
  'academic:read': 'Consultar la estructura académica',
  'attendance:write': 'Registrar asistencia',
  'attendance:read': 'Consultar asistencia',
  'justifications:submit': 'Enviar justificativos',
  'justifications:review': 'Aprobar o rechazar justificativos',
  'assignments:write': 'Crear y calificar tareas',
  'assignments:read': 'Consultar tareas',
  'submissions:write': 'Entregar tareas',
  'grades:write': 'Registrar calificaciones',
  'grades:read': 'Consultar calificaciones',
  'conduct:write': 'Registrar conducta e incidencias',
  'reports:generate': 'Generar boletines y actas',
  'analytics:read': 'Ver el tablero analítico',
  'library:read': 'Consultar la biblioteca',
  'library:write': 'Subir material a la biblioteca para sus clases',
  'library:manage': 'Gestionar la biblioteca de la institución',
  'platform:manage': 'Administrar la plataforma: instituciones y acceso a todas ellas',
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;
export type RoleKey = 'SUPER_ADMIN' | 'DIRECTOR' | 'TEACHER' | 'STUDENT' | 'GUARDIAN';

const ALL = Object.keys(PERMISSIONS) as PermissionKey[];

export const ROLE_PERMISSIONS: Record<RoleKey, PermissionKey[]> = {
  SUPER_ADMIN: ALL,
  DIRECTOR: ALL.filter((p) => !['submissions:write', 'justifications:submit', 'platform:manage'].includes(p)),
  TEACHER: [
    'academic:read',
    'attendance:write',
    'attendance:read',
    'justifications:review',
    'assignments:write',
    'assignments:read',
    'grades:write',
    'grades:read',
    'conduct:write',
    'library:read',
    'library:write',
  ],
  STUDENT: [
    'academic:read',
    'attendance:read',
    'justifications:submit',
    'assignments:read',
    'submissions:write',
    'grades:read',
    'library:read',
  ],
  GUARDIAN: ['academic:read', 'attendance:read', 'justifications:submit', 'assignments:read', 'grades:read', 'library:read'],
};

export const ROLE_NAMES: Record<RoleKey, string> = {
  SUPER_ADMIN: 'Administrador de la plataforma',
  DIRECTOR: 'Director',
  TEACHER: 'Docente',
  STUDENT: 'Estudiante',
  GUARDIAN: 'Representante',
};
