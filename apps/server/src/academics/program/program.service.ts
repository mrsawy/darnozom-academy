import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, FilterQuery, Model, Types } from 'mongoose';
import { AcademicsErrors, AcademicsSuccessMessages } from '@darnozom/shared-types';
import { TrainingCourse } from 'src/academics/training-course/entities/training-course.entity';
import { buildSoftDeleteSet, withNotDeletedFilter } from 'src/utils/soft-delete';
import { AcademicsActor } from '../common/actor';
import { CreateProgramDto, UpdateProgramDto } from './dto/program.dto';
import { Level } from '../level/entities/level.entity';
import { Program } from './entities/program.entity';

const oid = (id: string) => new Types.ObjectId(id);

@Injectable()
export class ProgramService {
  constructor(
    @InjectModel(Program.name) private readonly programModel: Model<Program>,
    @InjectModel(TrainingCourse.name) private readonly courseModel: Model<TrainingCourse>,
    @InjectModel(Level.name) private readonly levelModel: Model<Level>
  ) {}

  private async assertNameAvailable(actor: AcademicsActor, name: string, excludeId?: string, session?: ClientSession) {
    const filter: FilterQuery<Program> = withNotDeletedFilter({ organizationId: oid(actor.organizationId), name });
    if (excludeId) filter._id = { $ne: oid(excludeId) };
    const query = this.programModel.findOne(filter).lean();
    if (session) query.session(session);
    const existing = await query.exec();
    if (existing) throw new ConflictException(AcademicsErrors.PROGRAM_NAME_ALREADY_EXISTS);
  }

  async findAll(actor: AcademicsActor) {
    return (
      this.programModel
        .find(withNotDeletedFilter({ organizationId: oid(actor.organizationId) }))
        // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query#sort, not Array#sort
        .sort({ name: 1 })
        .lean()
        .exec()
    );
  }

  async findOne(actor: AcademicsActor, id: string, session?: ClientSession) {
    const query = this.programModel.findOne(withNotDeletedFilter({ _id: oid(id), organizationId: oid(actor.organizationId) })).lean();
    if (session) query.session(session);
    const program = await query.exec();
    if (!program) throw new NotFoundException(AcademicsErrors.PROGRAM_NOT_FOUND);
    return program;
  }

  async assertCourseInProgram(actor: AcademicsActor, programId: Types.ObjectId, courseId: Types.ObjectId, session: ClientSession) {
    const course = await this.courseModel
      .findOne({
        _id: courseId,
        programId,
        organizationId: oid(actor.organizationId),
        deletedAt: null,
      })
      .select('_id')
      .session(session)
      .lean()
      .exec();
    if (!course) throw new BadRequestException(AcademicsErrors.LEVEL_NOT_IN_PROGRAM);
  }

  async create(actor: AcademicsActor, dto: CreateProgramDto, session?: ClientSession) {
    const name = dto.name.trim();
    await this.assertNameAvailable(actor, name, undefined, session);
    const data = { ...dto, name, organizationId: oid(actor.organizationId) };
    const created = session ? (await this.programModel.create([data], { session }))[0] : await this.programModel.create(data);
    return created.toObject();
  }

  async update(actor: AcademicsActor, id: string, dto: UpdateProgramDto) {
    const changes: UpdateProgramDto = { ...dto };
    if (changes.name !== undefined) {
      changes.name = changes.name.trim();
      await this.assertNameAvailable(actor, changes.name, id);
    }
    const updated = await this.programModel
      .findOneAndUpdate(
        withNotDeletedFilter({ _id: oid(id), organizationId: oid(actor.organizationId) }),
        { $set: changes },
        { new: true, runValidators: true }
      )
      .lean()
      .exec();
    if (!updated) throw new NotFoundException(AcademicsErrors.PROGRAM_NOT_FOUND);
    return updated;
  }

  async remove(actor: AcademicsActor, id: string) {
    const program = await this.findOne(actor, id);
    const courses = await this.courseModel.countDocuments({ programId: program._id, deletedAt: null }).exec();
    if (courses > 0) throw new ConflictException(AcademicsErrors.HAS_DEPENDENTS);
    await this.programModel.updateOne({ _id: program._id }, { $set: buildSoftDeleteSet(actor._id) }).exec();
    return { message: AcademicsSuccessMessages.DELETED };
  }

  async findCourses(actor: AcademicsActor, programId: string) {
    const program = await this.findOne(actor, programId);
    return this.courseModel
      .find({ organizationId: oid(actor.organizationId), programId: program._id, deletedAt: null })
      .select('_id name programId')
      .lean()
      .exec();
  }

  async courseOptions(actor: AcademicsActor) {
    return (
      this.courseModel
        .find({ organizationId: oid(actor.organizationId), deletedAt: null })
        .select('_id name programId')
        // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query.prototype.sort, not Array#sort
        .sort({ name: 1 })
        .lean()
        .exec()
    );
  }

  private async findCourseInOrg(actor: AcademicsActor, courseId: string) {
    const course = await this.courseModel
      .findOne({ _id: oid(courseId), organizationId: oid(actor.organizationId), deletedAt: null })
      .select('_id')
      .lean()
      .exec();
    if (!course) throw new NotFoundException(AcademicsErrors.COURSE_NOT_FOUND_IN_ORGANIZATION);
    return course;
  }

  async createCourse(actor: AcademicsActor, name: string, linked?: { programId: Types.ObjectId; session: ClientSession }) {
    const data = { organizationId: oid(actor.organizationId), name: name.trim() };
    const created = linked
      ? (await this.courseModel.create([{ ...data, programId: linked.programId }], { session: linked.session }))[0]
      : await this.courseModel.create(data);
    const { _id, programId } = created.toObject();
    return { _id, name: created.name, programId: programId ?? null };
  }

  async findCourse(actor: AcademicsActor, courseId: string) {
    const course = await this.courseModel
      .findOne({ _id: oid(courseId), organizationId: oid(actor.organizationId), deletedAt: null })
      .select('_id name programId')
      .lean()
      .exec();
    if (!course) throw new NotFoundException(AcademicsErrors.COURSE_NOT_FOUND_IN_ORGANIZATION);
    const program = course.programId ? await this.findOne(actor, String(course.programId)).catch(() => null) : null;
    return {
      _id: course._id,
      name: course.name,
      programId: course.programId ?? null,
      programs: program ? [{ _id: program._id, name: program.name }] : [],
    };
  }

  async updateCourse(actor: AcademicsActor, courseId: string, name: string) {
    const course = await this.findCourseInOrg(actor, courseId);
    await this.courseModel.updateOne({ _id: course._id }, { $set: { name: name.trim() } }).exec();
    return { _id: course._id, name: name.trim() };
  }

  async removeCourse(actor: AcademicsActor, courseId: string) {
    const course = await this.courseModel
      .findOne({ _id: oid(courseId), organizationId: oid(actor.organizationId), deletedAt: null })
      .select('_id programId')
      .lean()
      .exec();
    if (!course) throw new NotFoundException(AcademicsErrors.COURSE_NOT_FOUND_IN_ORGANIZATION);
    if (course.programId) throw new ConflictException(AcademicsErrors.HAS_DEPENDENTS);
    const levels = await this.levelModel.countDocuments({ courseId: course._id, deletedAt: null }).exec();
    if (levels > 0) throw new ConflictException(AcademicsErrors.HAS_DEPENDENTS);
    await this.courseModel.updateOne({ _id: course._id }, { $set: buildSoftDeleteSet(actor._id) }).exec();
    return { message: AcademicsSuccessMessages.DELETED };
  }

  async linkCourse(actor: AcademicsActor, programId: string, courseId: string) {
    const program = await this.findOne(actor, programId);
    const course = await this.findCourseInOrg(actor, courseId);
    await this.courseModel.updateOne({ _id: course._id }, { $set: { programId: program._id } }).exec();
    return { programId, courseId };
  }

  async unlinkCourse(actor: AcademicsActor, courseId: string) {
    const course = await this.findCourseInOrg(actor, courseId);
    await this.courseModel.updateOne({ _id: course._id }, { $set: { programId: null } }).exec();
    return { courseId };
  }
}
