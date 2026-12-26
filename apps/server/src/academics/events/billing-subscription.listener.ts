import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { BILLING_SUBSCRIPTION_REMOVED_EVENT, BillingSubscriptionRemovedPayload } from 'src/billing/events/billing.events';
import { GroupStudentsService } from '../group/group-students.service';

@Injectable()
export class BillingSubscriptionListener {
  private readonly logger = new Logger(BillingSubscriptionListener.name);

  constructor(private readonly groupStudents: GroupStudentsService) {}

  /** A removed subscription means the student stops attending: take them out of the group. */
  @OnEvent(BILLING_SUBSCRIPTION_REMOVED_EVENT)
  async onSubscriptionRemoved(payload: BillingSubscriptionRemovedPayload): Promise<void> {
    try {
      await this.groupStudents.removeIfPresent(payload.organizationId, payload.groupId, payload.studentId);
    } catch (error) {
      // The subscription is already gone; a failure here must not undo or fail that.
      this.logger.error(`Could not remove student ${payload.studentId} from group ${payload.groupId}: ${(error as Error).message}`);
    }
  }
}
