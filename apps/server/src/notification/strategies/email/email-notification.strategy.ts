import { Injectable } from '@nestjs/common';
import { MailClient } from 'src/mail/mail.client';
import {
  INotificationStrategy,
  NotificationChannel,
  NotificationMessagePayload,
  NotificationSendResult,
} from '../interfaces/notification-strategy.interface';

@Injectable()
export class EmailNotificationStrategy implements INotificationStrategy {
  readonly channel = NotificationChannel.EMAIL;
  readonly providerName = 'brevo';

  constructor(private readonly mailClient: MailClient) {}

  isConfigured(): boolean {
    return this.mailClient.isConfigured();
  }

  async send(payload: NotificationMessagePayload): Promise<NotificationSendResult> {
    const base = { channel: this.channel, provider: this.providerName, timestamp: new Date() };
    const to = payload.recipient.email;
    if (!to) return { ...base, success: false, error: 'Recipient email is missing' };

    const tags = Array.isArray(payload.metadata?.tags) ? (payload.metadata.tags as string[]) : undefined;
    const result = await this.mailClient.send({
      to: { email: to, name: payload.recipient.name },
      subject: payload.subject || 'Islam Leaders Academy',
      html: payload.html || `<p>${payload.content ?? ''}</p>`,
      text: payload.content,
      tags,
    });
    return result.ok
      ? { ...base, success: true, messageId: result.messageId ?? (result.mocked ? `mock-email-${Date.now()}` : undefined) }
      : { ...base, success: false, error: result.error };
  }
}
