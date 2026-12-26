/**
 * One-off: groups no longer have a name. Drops the two unique indexes that were keyed on it (they would
 * make every new imported group collide with the next one) and removes the stored `name` field.
 *
 *   pnpm --filter server migrate:drop-group-name
 *   pnpm --filter server migrate:drop-group-name -- --prod
 *   pnpm --filter server migrate:drop-group-name -- --mongo-uri="mongodb+srv://..."
 */
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { MONGO_CONNECTION_OPTIONS } from '../../config/mongo.config';
import { Group, GroupSchema } from '../../academics/group/entities/group.entity';
import { resolveMigrationMongoUri } from './migration-mongo.util';

const { uri: mongoUri, source: mongoUriSource } = resolveMigrationMongoUri();
const INDEXES = ['unique_imported_group_name_per_program_level', 'unique_timetable_import_name_per_program_level'];

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    MongooseModule.forRoot(mongoUri, MONGO_CONNECTION_OPTIONS),
    MongooseModule.forFeature([{ name: Group.name, schema: GroupSchema }]),
  ],
})
class MigrationModule {}

async function bootstrap() {
  // eslint-disable-next-line no-console
  console.log(`[migrate:drop-group-name] connecting (source=${mongoUriSource})`);
  const app = await NestFactory.createApplicationContext(MigrationModule);
  const collection = app.get<Model<Group>>(getModelToken(Group.name)).collection;

  const existing = new Set((await collection.indexes()).map((index) => index.name));
  for (const name of INDEXES) {
    if (!existing.has(name)) continue;
    await collection.dropIndex(name);
    // eslint-disable-next-line no-console
    console.log(`[migrate:drop-group-name] dropped ${name}`);
  }
  const result = await collection.updateMany({ name: { $exists: true } }, { $unset: { name: '' } });
  // eslint-disable-next-line no-console
  console.log(`[migrate:drop-group-name] removed name from ${result.modifiedCount} groups`);
  await app.close();
}

bootstrap().catch((error) => {
  // eslint-disable-next-line no-console
  console.error('[migrate:drop-group-name] failed', error);
  process.exit(1);
});
