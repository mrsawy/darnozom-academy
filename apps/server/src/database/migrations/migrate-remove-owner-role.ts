/**
 * One-off, idempotent: the OWNER role no longer exists. OWNER had exactly the same permissions as ADMIN, so
 *   1. users whose primary role is OWNER become ADMIN,
 *   2. OWNER is pulled out of every user's `additionalRoles`,
 *   3. the OWNER document is deleted from the roles collection (this is what removes its tabs: the sidebar
 *      lists one "Users" tab per role that exists).
 *
 * It runs against raw collections, because the `Roles` enum no longer contains OWNER. Safe to re-run.
 *
 *   pnpm --filter server migrate:remove-owner-role
 *   pnpm --filter server migrate:remove-owner-role -- --prod
 *   pnpm --filter server migrate:remove-owner-role -- --dry-run
 *   pnpm --filter server migrate:remove-owner-role -- --mongo-uri="mongodb+srv://..."
 */
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { MONGO_CONNECTION_OPTIONS } from '../../config/mongo.config';
import { Role, RoleSchema } from '../../role/entities/role.entity';
import { User, UserSchema } from '../../user/entities/user.entity';
import { hasArgFlag, resolveMigrationMongoUri } from './migration-mongo.util';

const REMOVED_ROLE = 'OWNER';
const REPLACEMENT_ROLE = 'ADMIN';

const { uri: mongoUri, source: mongoUriSource } = resolveMigrationMongoUri();
const dryRun = hasArgFlag('--dry-run');

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    MongooseModule.forRoot(mongoUri, MONGO_CONNECTION_OPTIONS),
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Role.name, schema: RoleSchema },
    ]),
  ],
})
class MigrationModule {}

async function bootstrap() {
  // eslint-disable-next-line no-console
  console.log(`[migrate:remove-owner-role] connecting (source=${mongoUriSource}${dryRun ? ', dry-run' : ''})`);
  const app = await NestFactory.createApplicationContext(MigrationModule);
  const users = app.get<Model<User>>(getModelToken(User.name)).collection;
  const roles = app.get<Model<Role>>(getModelToken(Role.name)).collection;

  const primary = await users.countDocuments({ roleName: REMOVED_ROLE });
  const additional = await users.countDocuments({ additionalRoles: REMOVED_ROLE });
  const roleDocs = await roles.countDocuments({ name: REMOVED_ROLE });

  if (dryRun) {
    // eslint-disable-next-line no-console
    console.log(
      `[migrate:remove-owner-role] would move ${primary} primary-OWNER users to ${REPLACEMENT_ROLE}, strip OWNER from ${additional} users' additionalRoles, delete ${roleDocs} role document(s)`
    );
    await app.close();
    return;
  }

  // 1. Primary role. A user who already holds ADMIN as an extra role must not end up with it twice.
  const promoted = await users.updateMany({ roleName: REMOVED_ROLE }, { $set: { roleName: REPLACEMENT_ROLE } });
  await users.updateMany({ roleName: REPLACEMENT_ROLE, additionalRoles: REPLACEMENT_ROLE }, { $pull: { additionalRoles: REPLACEMENT_ROLE } } as never);
  // 2. Extra roles.
  const stripped = await users.updateMany({ additionalRoles: REMOVED_ROLE }, { $pull: { additionalRoles: REMOVED_ROLE } } as never);
  // 3. The role itself (and with it every tab built from it).
  const deleted = await roles.deleteMany({ name: REMOVED_ROLE });

  // eslint-disable-next-line no-console
  console.log(
    `[migrate:remove-owner-role] primary->${REPLACEMENT_ROLE}=${promoted.modifiedCount} additionalRoles stripped=${stripped.modifiedCount} roles deleted=${deleted.deletedCount}`
  );
  await app.close();
}

bootstrap().catch((error) => {
  // eslint-disable-next-line no-console
  console.error('[migrate:remove-owner-role] failed', error);
  process.exit(1);
});
