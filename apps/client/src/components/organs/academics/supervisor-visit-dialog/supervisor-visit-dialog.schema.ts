import * as yup from 'yup';

export const supervisorVisitSchema = yup.object({
  joinedAt: yup.string().required('required'),
  leftAt: yup
    .string()
    .required('required')
    .test('after-joined', 'leftAfterJoined', function (value) {
      const { joinedAt } = this.parent as { joinedAt?: string };
      if (!value || !joinedAt) return false;
      return new Date(value).getTime() > new Date(joinedAt).getTime();
    }),
  note: yup.string().max(500).default(''),
});

export type SupervisorVisitForm = yup.InferType<typeof supervisorVisitSchema>;

/** What the dialog hands back: instants as ISO strings, the note only when there is one. */
export interface SupervisorVisitValues {
  joinedAt: string;
  leftAt: string;
  note?: string;
}
