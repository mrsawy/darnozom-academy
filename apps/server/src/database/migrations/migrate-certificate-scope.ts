/**
 * One-off: give existing certificates the fields the instructor-awarded flow needs.
 *
 * Before, a certificate was one per group and student. Now it has a type (program, level or group) and a
 * scope key, and a student holds one certificate per scope, so the old unique index on (group, student) is
 * replaced by one on (student, scope). Existing certificates were all group certificates.
 *
 * Idempotent: rows that already have a scope key are left alone.
 *
 *   pnpm --filter server migrate:certificate-scope
 *   pnpm --filter server migrate:certificate-scope -- --prod
 *   pnpm --filter server migrate:certificate-scope -- --mongo-uri="mongodb+srv://..."
 */
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { CertificateType } from '@darnozom/shared-types';
import { MONGO_CONNECTION_OPTIONS } from '../../config/mongo.config';
import { Certificate, CertificateSchema } from '../../certificate/entities/certificate.entity';
import { Group, GroupSchema } from '../../academics/group/entities/group.entity';
import { resolveMigrationMongoUri } from './migration-mongo.util';

const TAG = '[migrate:certificate-scope]';
const OLD_UNIQUE_INDEX = 'groupId_1_studentId_1';
const { uri: mongoUri, source: mongoUriSource } = resolveMigrationMongoUri();

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    MongooseModule.forRoot(mongoUri, MONGO_CONNECTION_OPTIONS),
    MongooseModule.forFeature([
      { name: Certificate.name, schema: CertificateSchema },
      { name: Group.name, schema: GroupSchema },
    ]),
  ],
})
class MigrationModule {}

async function bootstrap() {
  // eslint-disable-next-line no-console
  console.log(`${TAG} connecting (source=${mongoUriSource})`);
  const app = await NestFactory.createApplicationContext(MigrationModule);
  const certificates = app.get<Model<Certificate>>(getModelToken(Certificate.name));
  const groups = app.get<Model<Group>>(getModelToken(Group.name));

  try {
    // The program comes from the group for certificates written before they carried it.
    const withoutProgram = await certificates
      .find({ programId: { $exists: false } })
      .select('groupId')
      .lean()
      .exec();
    let programsFilled = 0;
    for (const certificate of withoutProgram) {
      const group = await groups.findById(certificate.groupId).select('programId').lean().exec();
      if (!group?.programId) continue;
      await certificates.updateOne({ _id: certificate._id }, { $set: { programId: group.programId } }).exec();
      programsFilled++;
    }

    const typed = await certificates
      .updateMany({ scopeKey: { $exists: false } }, [
        { $set: { type: CertificateType.GROUP, scopeKey: { $concat: ['GROUP:', { $toString: '$groupId' }] } } },
      ])
      .exec();

    const indexes = await certificates.collection.indexes();
    if (indexes.some((index) => index.name === OLD_UNIQUE_INDEX && index.unique)) {
      await certificates.collection.dropIndex(OLD_UNIQUE_INDEX);
      // eslint-disable-next-line no-console
      console.log(`${TAG} dropped ${OLD_UNIQUE_INDEX}`);
    }
    await certificates.createIndexes();

    // eslint-disable-next-line no-console
    console.log(`${TAG} done: ${typed.modifiedCount} scoped, ${programsFilled} given their program`);
  } finally {
    await app.close();
  }
}

void bootstrap();
