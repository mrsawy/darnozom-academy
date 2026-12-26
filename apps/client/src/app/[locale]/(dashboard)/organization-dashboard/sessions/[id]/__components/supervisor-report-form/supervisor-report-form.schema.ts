import * as yup from 'yup';

export const SUPERVISOR_REPORT_MAX = 2000;

export const supervisorReportSchema = yup.object({
  text: yup.string().trim().required('required').max(SUPERVISOR_REPORT_MAX, 'tooLong'),
});

export type SupervisorReportForm = yup.InferType<typeof supervisorReportSchema>;
