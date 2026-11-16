export type Role = 'SUPER_ADMIN' | 'DIRECTOR' | 'TEACHER' | 'STUDENT' | 'GUARDIAN';

export interface Me {
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    roles: Role[];
    permissions: string[];
    institution: { id: string; name: string; countryCode: string; locale: string; timezone: string };
  };
  platform: { isAdmin: boolean; homeInstitutionId: string; managing: boolean };
  students: { studentId: string; firstName: string; lastName: string; isSelf: boolean; course: string | null }[];
  country: {
    countryCode: string;
    labels: Record<string, string>;
    attendanceMode: 'DAILY' | 'PER_LESSON';
    conduct: { type: 'QUALITATIVE'; codes: string[] } | { type: 'NUMERIC'; min: number; max: number };
    grading: {
      scale: { min: number; max: number; passing: number; decimals: number };
      qualitativeBands: { code: string; label: string; min: number }[];
      finalDecimals: number;
    };
  };
}

export interface Period {
  id: string;
  order: number;
  name: string;
  startDate: string;
  endDate: string;
  isClosed: boolean;
}

export interface AcademicYear {
  id: string;
  name: string;
  isCurrent: boolean;
  periods: Period[];
  gradeCategories: { id: string; code: string; name: string; kind: string; weight: number | null }[];
}

export interface Person {
  id: string;
  firstName: string;
  lastName: string;
}

export interface Course {
  id: string;
  name: string;
  section: string;
  capacity: number | null;
  enrolled: number;
  academicYear: { id: string; name: string };
  tutor: Person | null;
  subjects: { courseSubjectId: string; subject: { id: string; code: string; name: string }; teacher: Person; weeklyHours: number }[];
}

export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'EARLY_EXIT' | 'JUSTIFIED';

export interface UserRow {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  status: 'ACTIVE' | 'INVITED' | 'SUSPENDED';
  roles: Role[];
  student?: { studentId: string; guardians: { firstName: string; lastName: string }[] };
  guardianOf?: { studentId: string; firstName: string; lastName: string }[];
}

export interface Paginated<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number };
}

export interface GradeLevel {
  id: string;
  levelCode: string;
  name: string;
  yearNumber: number;
  track: string | null;
}

export interface Subject {
  id: string;
  code: string;
  name: string;
  area: string | null;
  isActive: boolean;
}
