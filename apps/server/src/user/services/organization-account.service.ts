import { Injectable } from '@nestjs/common';
import { ClientSession, Types } from 'mongoose';
import { Roles } from '@darnozom/shared-types';
import { CreateUserDto } from '@darnozom/shared-types/dto';
import { SubscriptionService } from 'src/subscription/services/subscription.service';
import { WalletService } from 'src/wallet/wallet.service';
import { UserService } from './user.service';

@Injectable()
export class OrganizationAccountService {
  constructor(
    private readonly users: UserService,
    private readonly wallets: WalletService,
    private readonly subscriptions: SubscriptionService
  ) {}

  async assertCapacity(organizationId: string, users: number, parents: number) {
    if (users) await this.subscriptions.assertWithinLimit(organizationId, 'usersPerSubscription', users);
    if (parents) await this.subscriptions.assertWithinLimit(organizationId, 'parentAccountsPerSubscription', parents);
  }

  async create(organizationId: Types.ObjectId, payload: CreateUserDto, session: ClientSession, deferEvents = false) {
    const userId = new Types.ObjectId();
    const walletId = new Types.ObjectId();
    const data = { ...payload, _id: userId, walletId, organizationId };
    const user = deferEvents ? await this.users.create(data, session, true) : await this.users.create(data, session);
    await this.wallets.create({ _id: walletId, userId, currency: payload.preferredCurrency }, session);
    await this.subscriptions.incrementUsage(String(organizationId), 'usersUsed', 1, session);
    if (payload.roleName === Roles.PARENT) {
      await this.subscriptions.incrementUsage(String(organizationId), 'parentUsersUsed', 1, session);
    }
    return user;
  }
}
