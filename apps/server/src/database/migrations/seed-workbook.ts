/**
 * Idempotent migration: seed one organization from the workbook «متابعة المناهج والمجموعات (٣-١١ سنة)»:
 * the Sharia catalog, the Quran tafseer tracker, متن الشاطبية, and the registered groups
 * (`academics/seeds/workbook-data.config.ts`), then every live group of the workbook «دورات الأكاديمية»
 * with its teacher, slots, students and their parent accounts (`academics/seeds/academy-groups-data.config.ts`).
 * Re-running adds nothing twice.
 *
 * Not part of `migrate:all`: it needs the organization to seed.
 *
 *   pnpm --filter server migrate:seed-workbook -- --org=<organizationId>
 *   pnpm --filter server migrate:seed-workbook -- --org=<organizationId> --prod
 */
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { MONGO_CONNECTION_OPTIONS } from '../../config/mongo.config';
import { AgeRange, AgeRangeSchema } from '../../age-range/entities/age-range.entity';
import { Organization, OrganizationSchema } from '../../organization/entities/organization.entity';
import { Program, ProgramSchema } from '../../academics/program/entities/program.entity';
import { Level, LevelSchema } from '../../academics/level/entities/level.entity';
import { AcademicSubject, AcademicSubjectSchema } from '../../academics/subject/entities/subject.entity';
import { TrainingCourse, TrainingCourseSchema } from '../../academics/training-course/entities/training-course.entity';
import { AcademicsCatalogSeeder } from '../../academics/seeds/academics-catalog.seeder';
import { WorkbookSeeder } from '../../academics/seeds/workbook-seeder';
import { AcademyGroupsSeeder } from '../../academics/seeds/academy-groups-seeder';
import { AcademySubscriptionsSeeder } from '../../academics/seeds/academy-subscriptions-seeder';
import { BillingSubscription, BillingSubscriptionSchema } from '../../billing/entities/subscription.entity';
import { LedgerEntry, LedgerEntrySchema } from '../../billing/entities/ledger-entry.entity';
import { Wallet, WalletSchema } from '../../wallet/entities/wallet.entity';
import { Subscription, SubscriptionSchema } from '../../subscription/entities/subscription.entity';
import { Group, GroupSchema } from '../../academics/group/entities/group.entity';
import { User, UserSchema } from '../../user/entities/user.entity';
import { getArgValue, resolveMigrationMongoUri } from './migration-mongo.util';

const TAG = '[migrate:seed-workbook]';
const { uri: mongoUri, source: mongoUriSource } = resolveMigrationMongoUri();

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    MongooseModule.forRoot(mongoUri, MONGO_CONNECTION_OPTIONS),
    MongooseModule.forFeature([
      { name: AgeRange.name, schema: AgeRangeSchema },
      { name: Organization.name, schema: OrganizationSchema },
      { name: Program.name, schema: ProgramSchema },
      { name: Level.name, schema: LevelSchema },
      { name: AcademicSubject.name, schema: AcademicSubjectSchema },
      { name: TrainingCourse.name, schema: TrainingCourseSchema },
      { name: Group.name, schema: GroupSchema },
      { name: User.name, schema: UserSchema },
      { name: Wallet.name, schema: WalletSchema },
      { name: Subscription.name, schema: SubscriptionSchema },
      { name: BillingSubscription.name, schema: BillingSubscriptionSchema },
      { name: LedgerEntry.name, schema: LedgerEntrySchema },
    ]),
  ],
})
class MigrationModule {}

async function bootstrap() {
  const org = getArgValue('--org');
  if (!org || !Types.ObjectId.isValid(org)) throw new Error(`${TAG} pass --org=<organizationId>`);
  const organizationId = new Types.ObjectId(org);

  // eslint-disable-next-line no-console
  console.log(`${TAG} connecting (source=${mongoUriSource})`);
  const app = await NestFactory.createApplicationContext(MigrationModule);
  const model = <T>(name: string) => app.get<Model<T>>(getModelToken(name));

  try {
    if (!(await model<Organization>(Organization.name).exists({ _id: organizationId }).exec())) {
      throw new Error(`${TAG} organization ${org} not found`);
    }
    const models = {
      ageRanges: model<AgeRange>(AgeRange.name),
      programs: model<Program>(Program.name),
      levels: model<Level>(Level.name),
      subjects: model<AcademicSubject>(AcademicSubject.name),
      courses: model<TrainingCourse>(TrainingCourse.name),
    };
    const organization = await model<Organization>(Organization.name)
      .findById(organizationId)
      .select('timezone')
      .lean<{ timezone?: string }>()
      .exec();
    const catalog = await new AcademicsCatalogSeeder(models).seed(organizationId);
    // eslint-disable-next-line no-console
    console.log(`${TAG} catalog`, JSON.stringify(catalog));
    const timezone = organization?.timezone && organization.timezone !== 'UTC' ? organization.timezone : 'Africa/Cairo';
    const summary = await new WorkbookSeeder({ ...models, groups: model<Group>(Group.name), users: model<User>(User.name) }).seed(
      organizationId,
      timezone
    );
    // eslint-disable-next-line no-console
    console.log(`${TAG} workbook`, JSON.stringify(summary, null, 2));
    const academy = await new AcademyGroupsSeeder({
      ...models,
      groups: model<Group>(Group.name),
      users: model<User>(User.name),
      wallets: model<Wallet>(Wallet.name),
      subscriptions: model<Subscription>(Subscription.name),
    }).seed(organizationId, timezone);
    // eslint-disable-next-line no-console
    console.log(`${TAG} academy groups`, JSON.stringify(academy, null, 2));
    const tuition = await new AcademySubscriptionsSeeder({
      groups: model<Group>(Group.name),
      users: model<User>(User.name),
      subscriptions: model<BillingSubscription>(BillingSubscription.name),
      ledger: model<LedgerEntry>(LedgerEntry.name),
    }).seed(organizationId);
    // eslint-disable-next-line no-console
    console.log(`${TAG} student subscriptions`, JSON.stringify(tuition, null, 2));
  } finally {
    await app.close();
  }
}

void bootstrap();
