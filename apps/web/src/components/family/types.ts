export interface StudentAssignment {
  id: string;
  title: string;
  instructions: string;
  type: string;
  subject: string;
  teacher: string;
  maxScore: number | null;
  dueAt: string;
  allowLate: boolean;
  state: 'pending' | 'submitted' | 'graded';
  overdue: boolean;
  attachments: { id: string; title: string; url: string | null; file: { id: string; fileName: string } | null }[];
  questions: import('@/lib/types').Question[];
  submission: { id: string; status: string; submittedAt: string | null; isLate: boolean; feedback: string | null; score: number | null } | null;
}

export interface Report {
  student: { name: string; course: string };
  academicYear: { name: string };
  scale: { min: number; max: number; passing: number };
  subjects: {
    subject: string;
    teacher: string;
    periods: { name: string; average: number | null; qualitativeCode: string | null; locked: boolean }[];
    final: { finalScore: number | null; supplementaryScore: number | null; qualitativeCode: string | null; status: string };
  }[];
  conduct: { period: string; score: number | null; qualitativeCode: string | null; comment: string | null }[];
  attendance: { absences: number; justified: number; late: number; total: number; rate: number | null };
  overall: { average: number | null; status: string; reasons: string[] };
}
