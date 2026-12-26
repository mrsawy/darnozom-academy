import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Queue } from 'bullmq';
import { REMINDER_SWEEP_EVERY_MS, SEND_SESSION_REMINDERS_JOB, SESSION_REMINDER_QUEUE } from './session-reminder.queue';

@Injectable()
export class SessionReminderScheduler implements OnModuleInit {
  private readonly logger = new Logger(SessionReminderScheduler.name);

  constructor(@InjectQueue(SESSION_REMINDER_QUEUE) private readonly queue: Queue) {}

  async onModuleInit(): Promise<void> {
    try {
      // upsert keeps exactly one repeatable schedule across restarts and multiple instances.
      await this.queue.upsertJobScheduler(
        SEND_SESSION_REMINDERS_JOB,
        { every: REMINDER_SWEEP_EVERY_MS },
        { name: SEND_SESSION_REMINDERS_JOB }
      );
    } catch (error) {
      this.logger.error(`Could not schedule session reminders: ${(error as Error).message}`);
    }
  }
}
