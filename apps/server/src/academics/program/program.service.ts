import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, FilterQuery, Model, Types } from 'mongoose';
import { AcademicsErrors, AcademicsSuccessMessages } from '@darnozom/shared-types';
import { TrainingCourse } from 'src/academics/training-course/entities/training-course.entity';
import { buildSoftDeleteSet, withNotDeletedFilter } from 'src/utils/soft-delete';
import { AcademicsActor } from '../common/actor';
import { CreateProgramDto, UpdateProgramDto } from './dto/program.dto';
import { Group } from '../group/entities/group.entity';
import { Program } from './entities/program.entity';

const oid = (id: string) => new Types.ObjectId(id);

@Injectable()
export class ProgramService {
  constructor(
    @InjectModel(Program.name) private readonly programModel: Model<Program>,
    @InjectModel(TrainingCourse.name) private readonly courseModel: Model<TrainingCourse>,
    @InjectModel(Group.name) private readonly groupModel: Model<Group>
  ) {}

  /** Finds a program by its exact name, creating it when missing (used by imports and quick groups). */
  async findOrCreateByName(actor: AcademicsActor, name: string, session: ClientSession) {
    const existing = await this.programModel
      .findOne(withNotDeletedFilter({ organizationId: oid(actor.organizationId), name: name.trim() }))
      .session(session)
      .lean()
      .exec();
    return existing ?? this.create(actor, { name }, session);
  }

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
    const [courses, groups] = await Promise.all([
      this.courseModel.exists(withNotDeletedFilter({ programId: program._id })).exec(),
      this.groupModel.exists(withNotDeletedFilter({ programId: program._id })).exec(),
    ]);
    if (courses || groups) throw new ConflictException(AcademicsErrors.HAS_DEPENDENTS);
    await this.programModel.updateOne({ _id: program._id }, { $set: buildSoftDeleteSet(actor._id) }).exec();
    return { message: AcademicsSuccessMessages.DELETED };
  }
}
