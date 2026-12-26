import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailMessage, MailResult } from './mail.types';

const BREVO_SEND_URL = 'https://api.brevo.com/v3/smtp/email';
const SEND_TIMEOUT_MS = 10_000;

/** The one transactional email transport for the whole server (Brevo). */
@Injectable()
export class MailClient {
  private readonly logger = new Logger(MailClient.name);
  private readonly apiKey?: string;
  private readonly fromEmail: string;
  private readonly fromName: string;

  constructor(config: ConfigService) {
    this.apiKey = config.get<string>('BREVO_API_KEY') || undefined;
    this.fromEmail = config.get<string>('EMAIL_FROM') ?? 'info@islamleadersacademy.com';
    this.fromName = config.get<string>('EMAIL_FROM_NAME') ?? 'Islam Leaders Academy';
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  async send(message: MailMessage): Promise<MailResult> {
    if (!this.apiKey) {
      this.logger.warn(`BREVO_API_KEY is not set; not sending "${message.subject}"`);
      return { ok: true, mocked: true };
    }

    try {
      const response = await fetch(BREVO_SEND_URL, {
        method: 'POST',
        headers: { 'api-key': this.apiKey, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender: { email: this.fromEmail, name: this.fromName },
          to: [message.to.name ? { email: message.to.email, name: message.to.name } : { email: message.to.email }],
          subject: message.subject,
          htmlContent: message.html,
          ...(message.text ? { textContent: message.text } : {}),
          ...(message.tags?.length ? { tags: message.tags } : {}),
        }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      const body = (await response.json().catch(() => ({}))) as { messageId?: string; message?: string; code?: string };
      if (!response.ok) {
        const error = body.message ?? body.code ?? `Brevo responded ${response.status}`;
        this.logger.error(`Brevo rejected "${message.subject}": ${error}`);
        return { ok: false, error };
      }
      return { ok: true, messageId: body.messageId };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.logger.error(`Brevo send failed for "${message.subject}": ${error}`);
      return { ok: false, error };
    }
  }
}
