export interface MailAddress {
  email: string;
  name?: string;
}

export interface MailMessage {
  to: MailAddress;
  subject: string;
  html: string;
  text?: string;
  /** Brevo tags, used to group sends in the Brevo dashboard (e.g. 'session-reminder'). */
  tags?: string[];
}

export interface MailResult {
  ok: boolean;
  messageId?: string;
  error?: string;
  /** True when no API key is configured and the send was only logged. */
  mocked?: boolean;
}
