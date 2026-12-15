import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, FilterQuery, Model, Types } from 'mongoose';
import { AcademicsErrors, AcademicsSuccessMessages } from '@darnozom/shared-types';
import { buildSoftDeleteSet, withNotDeletedFilter } from 'src/utils/soft-delete';
import { AcademicsActor } from '../common/actor';
import { Group } from '../group/entities/group.entity';
import { Level } from '../level/entities/level.entity';
import { Program } from '../program/entities/program.entity';
import { AcademicSubject } from '../subject/entities/subject.entity';
import { CreateTrainingCourseDto, FindTrainingCoursesPayload, UpdateTrainingCourseDto } from './dto/training-course.dto';
import { TrainingCourse } from './entities/training-course.entity';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));

interface ExistsQuery {
  session(session: ClientSession): unknown;
  exec(): Promise<unknown>;
}

export interface CourseLean {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  programId: Types.ObjectId;
  levelId: Types.ObjectId;
  subjectId?: Types.ObjectId | null;
  name: string;
  description?: string;
  order: number;
  suggestedSessions?: number | null;
}

@Injectable()
export class TrainingCourseService {
  constructor(
    @InjectModel(TrainingCourse.name) private readonly courseModel: Model<TrainingCourse>,
    @InjectModel(Program.name) private readonly programModel: Model<Program>,
    @InjectModel(Level.name) private readonly levelModel: Model<Level>,
    @InjectModel(AcademicSubject.name) private readonly subjectModel: Model<AcademicSubject>,
    @InjectModel(Group.name) private readonly groupModel: Model<Group>
  ) {}

  private async assertRefs(
    actor: AcademicsActor,
    refs: { programId?: string; levelId?: string; subjectId?: string | null },
    session?: ClientSession
  ) {
    const organizationId = oid(actor.organizationId);
    const check = async (exists: (filter: FilterQuery<unknown>) => ExistsQuery, id: string | null | undefined, error: string) => {
      if (!id) return;
      const query = exists(withNotDeletedFilter({ _id: oid(id), organizationId }));
      if (session) query.session(session);
      if (!(await query.exec())) throw new NotFoundException(error);
    };
    await check((filter) => this.programModel.exists(filter), refs.programId, AcademicsErrors.PROGRAM_NOT_FOUND);
    await check((filter) => this.levelModel.exists(filter), refs.levelId, AcademicsErrors.LEVEL_NOT_FOUND);
    await check((filter) => this.subjectModel.exists(filter), refs.subjectId, AcademicsErrors.SUBJECT_NOT_FOUND);
  }

  private async assertNameAvailable(
    actor: AcademicsActor,
    key: { programId: Types.ObjectId; levelId: Types.ObjectId; name: string },
    excludeId?: Types.ObjectId,
    session?: ClientSession
  ) {
    const filter: FilterQuery<TrainingCourse> = withNotDeletedFilter({ organizationId: oid(actor.organizationId), ...key });
    if (excludeId) filter._id = { $ne: excludeId };
    const query = this.courseModel.exists(filter);
    if (session) query.session(session);
    if (await query.exec()) throw new ConflictException(AcademicsErrors.COURSE_NAME_ALREADY_EXISTS);
  }

  private async nextOrder(organizationId: Types.ObjectId, programId: Types.ObjectId, levelId: Types.ObjectId, session?: ClientSession) {
    const query = this.courseModel
      .findOne(withNotDeletedFilter({ organizationId, programId, levelId }))
      // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query#sort, not Array#sort
      .sort({ order: -1 })
      .select('order')
      .lean<{ order: number } | null>();
    if (session) query.session(session);
    const last = await query.exec();
    return (last?.order ?? 0) + 1;
  }

  async findAll(actor: AcademicsActor, filter: FindTrainingCoursesPayload = {}): Promise<CourseLean[]> {
    return (
      this.courseModel
        .find(
          withNotDeletedFilter({
            organizationId: oid(actor.organizationId),
            ...(filter.programId ? { programId: oid(filter.programId) } : {}),
            ...(filter.levelId ? { levelId: oid(filter.levelId) } : {}),
            ...(filter.subjectId ? { subjectId: oid(filter.subjectId) } : {}),
          })
        )
        // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query#sort, not Array#sort
        .sort({ programId: 1, levelId: 1, order: 1, name: 1 })
        .lean<CourseLean[]>()
        .exec()
    );
  }

  /** The courses a new group of this program and level starts with, in order. */
  async forProgramLevel(actor: AcademicsActor, programId: Types.ObjectId, levelId: Types.ObjectId, session?: ClientSession): Promise<CourseLean[]> {
    const query = this.courseModel
      .find(withNotDeletedFilter({ organizationId: oid(actor.organizationId), programId, levelId }))
      // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query#sort, not Array#sort
      .sort({ order: 1, name: 1 })
      .lean<CourseLean[]>();
    if (session) query.session(session);
    return query.exec();
  }

  /** Loads the given courses of the organization, in the order given; throws when any is missing. */
  async findMany(actor: AcademicsActor, ids: string[], session?: ClientSession): Promise<CourseLean[]> {
    const query = this.courseModel
      .find(withNotDeletedFilter({ organizationId: oid(actor.organizationId), _id: { $in: ids.map((id) => oid(id)) } }))
      .lean<CourseLean[]>();
    if (session) query.session(session);
    const found = new Map((await query.exec()).map((course) => [String(course._id), course]));
    return ids.map((id) => {
      const course = found.get(id);
      if (!course) throw new NotFoundException(AcademicsErrors.COURSE_NOT_FOUND_IN_ORGANIZATION);
      return course;
    });
  }

  async findOne(actor: AcademicsActor, id: string, session?: ClientSession): Promise<CourseLean> {
    const query = this.courseModel
      .findOne(withNotDeletedFilter({ _id: oid(id), organizationId: oid(actor.organizationId) }))
      .lean<CourseLean | null>();
    if (session) query.session(session);
    const course = await query.exec();
    if (!course) throw new NotFoundException(AcademicsErrors.COURSE_NOT_FOUND_IN_ORGANIZATION);
    return course;
  }

  /** Finds a course by name within a program and level, creating it at the end when missing (used by imports). */
  async findOrCreateByName(
    actor: AcademicsActor,
    key: { programId: Types.ObjectId; levelId: Types.ObjectId; name: string; subjectId?: Types.ObjectId | null },
    session: ClientSession
  ): Promise<CourseLean> {
    const organizationId = oid(actor.organizationId);
    const existing = await this.courseModel
      .findOne(withNotDeletedFilter({ organizationId, programId: key.programId, levelId: key.levelId, name: key.name.trim() }))
      .session(session)
      .lean<CourseLean | null>()
      .exec();
    if (existing) return existing;
    return this.create(
      actor,
      {
        name: key.name,
        programId: String(key.programId),
        levelId: String(key.levelId),
        ...(key.subjectId ? { subjectId: String(key.subjectId) } : {}),
      },
      session
    );
  }

  async create(actor: AcademicsActor, dto: CreateTrainingCourseDto, session?: ClientSession): Promise<CourseLean> {
    await this.assertRefs(actor, dto, session);
    const organizationId = oid(actor.organizationId);
    const programId = oid(dto.programId);
    const levelId = oid(dto.levelId);
    const name = dto.name.trim();
    await this.assertNameAvailable(actor, { programId, levelId, name }, undefined, session);
    const data = {
      organizationId,
      programId,
      levelId,
      subjectId: dto.subjectId ? oid(dto.subjectId) : null,
      name,
      description: dto.description,
      order: dto.order ?? (await this.nextOrder(organizationId, programId, levelId, session)),
      suggestedSessions: dto.suggestedSessions ?? null,
    };
    const created = session ? (await this.courseModel.create([data], { session }))[0] : await this.courseModel.create(data);
    return created.toObject() as unknown as CourseLean;
  }

  async update(actor: AcademicsActor, id: string, dto: UpdateTrainingCourseDto): Promise<CourseLean> {
    const course = await this.findOne(actor, id);
    await this.assertRefs(actor, dto);
    const programId = dto.programId ? oid(dto.programId) : course.programId;
    const levelId = dto.levelId ? oid(dto.levelId) : course.levelId;
    const name = dto.name === undefined ? course.name : dto.name.trim();
    if (dto.name !== undefined || dto.programId || dto.levelId) await this.assertNameAvailable(actor, { programId, levelId, name }, course._id);
    const { subjectId, ...rest } = dto;
    const changes: Record<string, unknown> = {
      ...rest,
      name,
      programId,
      levelId,
      ...(subjectId === undefined ? {} : { subjectId: subjectId === null ? null : oid(subjectId) }),
    };
    const updated = await this.courseModel
      .findOneAndUpdate({ _id: course._id }, { $set: changes }, { new: true, runValidators: true })
      .lean<CourseLean | null>()
      .exec();
    if (!updated) throw new NotFoundException(AcademicsErrors.COURSE_NOT_FOUND_IN_ORGANIZATION);
    return updated;
  }

  async reorder(actor: AcademicsActor, programId: string, levelId: string, courseIds: string[]): Promise<CourseLean[]> {
    const current = await this.forProgramLevel(actor, oid(programId), oid(levelId));
    const known = new Set(current.map((course) => String(course._id)));
    if (new Set(courseIds).size !== courseIds.length || courseIds.length !== known.size || courseIds.some((id) => !known.has(id))) {
      throw new BadRequestException(AcademicsErrors.GROUP_COURSES_INVALID);
    }
    if (courseIds.length > 0) {
      await this.courseModel.bulkWrite(
        courseIds.map((id, index) => ({ updateOne: { filter: { _id: oid(id) }, update: { $set: { order: index + 1 } } } }))
      );
    }
    return this.forProgramLevel(actor, oid(programId), oid(levelId));
  }

  async remove(actor: AcademicsActor, id: string) {
    const course = await this.findOne(actor, id);
    const inUse = await this.groupModel.exists(withNotDeletedFilter({ 'courses.courseId': course._id })).exec();
    if (inUse) throw new ConflictException(AcademicsErrors.HAS_DEPENDENTS);
    await this.courseModel.updateOne({ _id: course._id }, { $set: buildSoftDeleteSet(actor._id) }).exec();
    return { message: AcademicsSuccessMessages.DELETED };
  }
}
