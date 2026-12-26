import type { StudentDashboardReports } from '@darnozom/shared-types';

/** How many courses the progress chart lists, highest progress first. */
export const COURSE_PROGRESS_TOP = 5;

export interface StudentDashboardReportsProps {
  data: StudentDashboardReports | undefined;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  onRetry: () => void;
}
