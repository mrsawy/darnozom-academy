/**
 * Merges levels that are the same by name (legacy per-course levels, or imports that created twins) into one,
 * per organization. Levels are now shared across programs, so twins only show up as duplicates.
 *
 * For each set of twins: the richest level is kept (age ranges, then most references, then oldest); its age ranges
 * become the union of all twins'; groups, courses, certificates and templates move to it; the twins are soft-deleted.
 * A course that would collide with one already on the kept level (same program and name) is merged into it: groups
 * and sessions are pointed at the kept course and the duplicate course is soft-deleted.
 *
 * Prints the plan and changes nothing unless `--apply` is passed. Safe to re-run.
 *
 *   pnpm --filter server migrate:merge-duplicate-levels                 # plan only
 *   pnpm --filter server migrate:merge-duplicate-levels -- --apply
 *   pnpm --filter server migrate:merge-duplicate-levels -- --apply --prod
 */
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { MONGO_CONNECTION_OPTIONS } from '../../config/mongo.config';
import { Level, LevelSchema } from '../../academics/level/entities/level.entity';
import { TrainingCourse, TrainingCourseSchema } from '../../academics/training-course/entities/training-course.entity';
import { Group, GroupSchema } from '../../academics/group/entities/group.entity';
import { Session, SessionSchema } from '../../academics/session/entities/session.entity';
import { Certificate, CertificateSchema } from '../../certificate/entities/certificate.entity';
import { CertificateTemplate, CertificateTemplateSchema } from '../../certificate/entities/certificate-template.entity';
import { planLevelMerges, type LevelForMerge } from '../../academics/level/merge-duplicate-levels';
import { hasArgFlag, resolveMigrationMongoUri } from './migration-mongo.util';

const TAG = '[migrate:merge-duplicate-levels]';
const APPLY = hasArgFlag('--apply');
const { uri: mongoUri, source: mongoUriSource } = resolveMigrationMongoUri();
const log = (message: string) => {
  // eslint-disable-next-line no-console
  console.log(`${TAG} ${message}`);
};

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    MongooseModule.forRoot(mongoUri, MONGO_CONNECTION_OPTIONS),
    MongooseModule.forFeature([
      { name: Level.name, schema: LevelSchema },
      { name: TrainingCourse.name, schema: TrainingCourseSchema },
      { name: Group.name, schema: GroupSchema },
      { name: Session.name, schema: SessionSchema },
      { name: Certificate.name, schema: CertificateSchema },
      { name: CertificateTemplate.name, schema: CertificateTemplateSchema },
    ]),
  ],
})
class MigrationModule {}

async function bootstrap() {
  log(`connecting (source=${mongoUriSource}, ${APPLY ? 'APPLY' : 'plan only'})`);
  const app = await NestFactory.createApplicationContext(MigrationModule, { logger: ['error', 'warn'] });
  const levels = app.get<Model<Level>>(getModelToken(Level.name));
  const courses = app.get<Model<TrainingCourse>>(getModelToken(TrainingCourse.name));
  const groups = app.get<Model<Group>>(getModelToken(Group.name));
  const sessions = app.get<Model<Session>>(getModelToken(Session.name));
  const certificates = app.get<Model<Certificate>>(getModelToken(Certificate.name));
  const templates = app.get<Model<CertificateTemplate>>(getModelToken(CertificateTemplate.name));

  try {
    const organizations = await levels.distinct('organizationId', { deletedAt: null }).exec();
    let merged = 0;
    for (const organizationId of organizations) {
      const rows = await levels.find({ organizationId, deletedAt: null }).lean().exec();
      const forMerge: LevelForMerge[] = [];
      for (const row of rows) {
        const [inGroups, inCourses, inCerts, inTemplates] = await Promise.all([
          groups.countDocuments({ levelId: row._id }),
          courses.countDocuments({ levelId: row._id, deletedAt: null }),
          certificates.countDocuments({ levelId: row._id }),
          templates.countDocuments({ levelId: row._id }),
        ]);
        forMerge.push({
          id: String(row._id),
          name: row.name,
          ageRangeIds: (row.ageRangeIds ?? []).map(String),
          references: inGroups + inCourses + inCerts + inTemplates,
          createdAt: (row as { createdAt?: Date }).createdAt ? new Date((row as { createdAt?: Date }).createdAt as Date).getTime() : 0,
        });
      }
      for (const plan of planLevelMerges(forMerge)) {
        log(
          `org ${organizationId}: "${plan.keep.name}" keeps ${plan.keep.id}, merges ${plan.drop.map((d) => `${d.id} (${d.references} refs)`).join(', ')}`
        );
        merged += plan.drop.length;
        if (!APPLY) continue;
        const keepId = new Types.ObjectId(plan.keep.id);
        const now = new Date();
        for (const drop of plan.drop) {
          const dropId = new Types.ObjectId(drop.id);
          // Courses: merge into an identical one (same program and name) on the kept level, otherwise move.
          const droppedCourses = await courses.find({ levelId: dropId, deletedAt: null }).lean().exec();
          for (const course of droppedCourses) {
            const twin = await courses
              .findOne({ organizationId, programId: course.programId, levelId: keepId, name: course.name, deletedAt: null })
              .lean()
              .exec();
            if (twin) {
              await groups
                .updateMany(
                  { 'courses.courseId': course._id },
                  { $set: { 'courses.$[c].courseId': twin._id } },
                  { arrayFilters: [{ 'c.courseId': course._id }] }
                )
                .exec();
              await sessions.updateMany({ courseId: course._id }, { $set: { courseId: twin._id } }).exec();
              await courses.updateOne({ _id: course._id }, { $set: { deletedAt: now } }).exec();
            } else {
              await courses.updateOne({ _id: course._id }, { $set: { levelId: keepId } }).exec();
            }
          }
          await groups.updateMany({ levelId: dropId }, { $set: { levelId: keepId } }).exec();
          await certificates.updateMany({ levelId: dropId }, { $set: { levelId: keepId } }).exec();
          await templates.updateMany({ levelId: dropId }, { $set: { levelId: keepId } }).exec();
          const dropRow = rows.find((row) => String(row._id) === drop.id);
          const keepRow = rows.find((row) => String(row._id) === plan.keep.id);
          if (dropRow?.certificateRules && !keepRow?.certificateRules) {
            await levels.updateOne({ _id: keepId }, { $set: { certificateRules: dropRow.certificateRules } }).exec();
          }
          await levels.updateOne({ _id: dropId }, { $set: { deletedAt: now } }).exec();
        }
        await levels.updateOne({ _id: keepId }, { $set: { ageRangeIds: plan.ageRangeIds.map((id) => new Types.ObjectId(id)) } }).exec();
      }
    }
    log(`${APPLY ? 'merged' : 'would merge'} ${merged} duplicate level(s)${APPLY || merged === 0 ? '' : ' - rerun with --apply'}`);
  } finally {
    await app.close();
  }
}

void bootstrap();
