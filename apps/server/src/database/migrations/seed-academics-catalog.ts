/**
 * Idempotent migration: seed one organization's academic catalog (programs, levels, subjects, courses)
 * from `academics/seeds/academics-catalog.config.ts`.
 *
 * Not part of `migrate:all`: it needs the organization to seed.
 *
 *   pnpm --filter server migrate:seed-academics-catalog -- --org=<organizationId>
 *   pnpm --filter server migrate:seed-academics-catalog -- --org=<organizationId> --prod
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
import { getArgValue, resolveMigrationMongoUri } from './migration-mongo.util';

const TAG = '[migrate:seed-academics-catalog]';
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
    const summary = await new AcademicsCatalogSeeder({
      ageRanges: model<AgeRange>(AgeRange.name),
      programs: model<Program>(Program.name),
      levels: model<Level>(Level.name),
      subjects: model<AcademicSubject>(AcademicSubject.name),
      courses: model<TrainingCourse>(TrainingCourse.name),
    }).seed(organizationId);
    // eslint-disable-next-line no-console
    console.log(`${TAG} done`, JSON.stringify(summary));
  } finally {
    await app.close();
  }
}

void bootstrap();
