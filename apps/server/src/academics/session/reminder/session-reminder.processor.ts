import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { SessionReminderService } from './session-reminder.service';
import { SEND_SESSION_REMINDERS_JOB, SESSION_REMINDER_QUEUE } from './session-reminder.queue';

@Processor(SESSION_REMINDER_QUEUE)
export class SessionReminderProcessor extends WorkerHost {
  constructor(private readonly reminders: SessionReminderService) {
    super();
  }

  async process(job: Job): Promise<number> {
    if (job.name !== SEND_SESSION_REMINDERS_JOB) return 0;
    return this.reminders.sendDue(new Date());
  }
}
