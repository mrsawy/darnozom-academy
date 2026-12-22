/**
 * One-off: set the shared seed password (`Password123`) on accounts that were created by the
 * seeds before they all used it, because the seeds never touch an account that already exists.
 *
 * Matches: the workbook import accounts (academy-workbook-*@example.com), the dev seed's
 * platform admin / super admins (admin@lms-platform.com, *@lms-seed.dev) and PLATFORM_ADMIN_EMAIL.
 * `--all` resets EVERY user (local databases of faker users only; never use it on production).
 * `--dry-run` only counts.
 *
 *   pnpm --filter server migrate:reset-seeded-passwords -- --dry-run
 *   pnpm --filter server migrate:reset-seeded-passwords
 *   pnpm --filter server migrate:reset-seeded-passwords -- --prod
 *   pnpm --filter server migrate:reset-seeded-passwords -- --all
 */
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import * as bcrypt from 'bcrypt';
import { MONGO_CONNECTION_OPTIONS } from '../../config/mongo.config';
import { User, UserSchema } from '../../user/entities/user.entity';
import { SEED_PASSWORD } from '../../user/seeds/seed-password';
import { hasArgFlag, resolveMigrationMongoUri } from './migration-mongo.util';

const TAG = '[migrate:reset-seeded-passwords]';
const { uri: mongoUri, source: mongoUriSource } = resolveMigrationMongoUri();

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    MongooseModule.forRoot(mongoUri, MONGO_CONNECTION_OPTIONS),
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }]),
  ],
})
class MigrationModule {}

async function bootstrap() {
  const dryRun = hasArgFlag('--dry-run');
  const all = hasArgFlag('--all');
  // eslint-disable-next-line no-console
  console.log(`${TAG} connecting (source=${mongoUriSource})${dryRun ? ' [dry-run]' : ''}${all ? ' [ALL users]' : ''}`);

  const app = await NestFactory.createApplicationContext(MigrationModule);
  const userModel = app.get<Model<User>>(getModelToken(User.name));

  const adminEmail = process.env.PLATFORM_ADMIN_EMAIL?.trim().toLowerCase();
  const filter = all
    ? {}
    : {
        $or: [
          { email: /^academy-workbook-.*@example\.com$/ },
          { email: 'admin@lms-platform.com' },
          { email: /@lms-seed\.dev$/ },
          ...(adminEmail ? [{ email: adminEmail }] : []),
        ],
      };

  const matched = await userModel.countDocuments(filter);
  // eslint-disable-next-line no-console
  console.log(`${TAG} ${matched} account(s) matched`);

  if (!dryRun && matched > 0) {
    const password = await bcrypt.hash(SEED_PASSWORD, 10);
    const result = await userModel.updateMany(filter, { $set: { password } });
    // eslint-disable-next-line no-console
    console.log(`${TAG} updated ${result.modifiedCount} account(s)`);
  }

  await app.close();
  // eslint-disable-next-line unicorn/no-process-exit, n/no-process-exit
  process.exit(0);
}

bootstrap().catch((error: unknown) => {
  // eslint-disable-next-line no-console
  console.error(`${TAG} failed`, error);
  // eslint-disable-next-line unicorn/no-process-exit, n/no-process-exit
  process.exit(1);
});
