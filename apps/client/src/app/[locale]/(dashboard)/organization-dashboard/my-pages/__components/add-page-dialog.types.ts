export interface AddPageDialogProps {
  /** When true, the trigger is disabled (e.g. plan page cap reached). */
  addDisabled?: boolean;
  /** Optional native tooltip when the trigger is disabled. */
  addDisabledTitle?: string;
  /** Academy slug, used to link imported pages to each other. */
  organizationSlug?: string;
}
