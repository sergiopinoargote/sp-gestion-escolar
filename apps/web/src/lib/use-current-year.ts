'use client';

import type { AcademicYear } from './types';
import { useApi } from './use-api';

export function useCurrentYear() {
  const years = useApi<AcademicYear[]>('/academic-years');
  const year = years.data?.find((y) => y.isCurrent) ?? null;
  return { ...years, year };
}
