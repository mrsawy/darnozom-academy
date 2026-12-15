import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, FilterQuery, Model, Types } from 'mongoose';
import { AcademicsErrors, AcademicsSuccessMessages } from '@darnozom/shared-types';
import { buildSoftDeleteSet, withNotDeletedFilter } from 'src/utils/soft-delete';
import { AcademicsActor } from '../common/actor';
import { TrainingCourse } from '../training-course/entities/training-course.entity';
import { CreateSubjectDto, UpdateSubjectDto } from './dto/subject.dto';
import { AcademicSubject } from './entities/subject.entity';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));

@Injectable()
export class SubjectService {
  constructor(
    @InjectModel(AcademicSubject.name) private readonly subjectModel: Model<AcademicSubject>,
    @InjectModel(TrainingCourse.name) private readonly courseModel: Model<TrainingCourse>
  ) {}

  private async assertNameAvailable(actor: AcademicsActor, name: string, excludeId?: string, session?: ClientSession) {
    const filter: FilterQuery<AcademicSubject> = withNotDeletedFilter({ organizationId: oid(actor.organizationId), name });
    if (excludeId) filter._id = { $ne: oid(excludeId) };
    const query = this.subjectModel.findOne(filter).lean();
    if (session) query.session(session);
    if (await query.exec()) throw new ConflictException(AcademicsErrors.SUBJECT_NAME_ALREADY_EXISTS);
  }

  async findAll(actor: AcademicsActor) {
    return (
      this.subjectModel
        .find(withNotDeletedFilter({ organizationId: oid(actor.organizationId) }))
        // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query#sort, not Array#sort
        .sort({ name: 1 })
        .lean()
        .exec()
    );
  }

  async findOne(actor: AcademicsActor, id: string, session?: ClientSession) {
    const query = this.subjectModel.findOne(withNotDeletedFilter({ _id: oid(id), organizationId: oid(actor.organizationId) })).lean();
    if (session) query.session(session);
    const subject = await query.exec();
    if (!subject) throw new NotFoundException(AcademicsErrors.SUBJECT_NOT_FOUND);
    return subject;
  }

  /** Finds a subject by its exact name, creating it when missing (used by imports). */
  async findOrCreateByName(actor: AcademicsActor, name: string, session: ClientSession) {
    const trimmed = name.trim();
    const existing = await this.subjectModel
      .findOne(withNotDeletedFilter({ organizationId: oid(actor.organizationId), name: trimmed }))
      .session(session)
      .lean()
      .exec();
    return existing ?? this.create(actor, { name: trimmed }, session);
  }

  async create(actor: AcademicsActor, dto: CreateSubjectDto, session?: ClientSession) {
    const name = dto.name.trim();
    await this.assertNameAvailable(actor, name, undefined, session);
    const data = { ...dto, name, organizationId: oid(actor.organizationId) };
    const created = session ? (await this.subjectModel.create([data], { session }))[0] : await this.subjectModel.create(data);
    return created.toObject();
  }

  async update(actor: AcademicsActor, id: string, dto: UpdateSubjectDto) {
    const changes: UpdateSubjectDto = { ...dto };
    if (changes.name !== undefined) {
      changes.name = changes.name.trim();
      await this.assertNameAvailable(actor, changes.name, id);
    }
    const updated = await this.subjectModel
      .findOneAndUpdate(
        withNotDeletedFilter({ _id: oid(id), organizationId: oid(actor.organizationId) }),
        { $set: changes },
        { new: true, runValidators: true }
      )
      .lean()
      .exec();
    if (!updated) throw new NotFoundException(AcademicsErrors.SUBJECT_NOT_FOUND);
    return updated;
  }

  async remove(actor: AcademicsActor, id: string) {
    const subject = await this.findOne(actor, id);
    const courses = await this.courseModel.countDocuments({ subjectId: subject._id, deletedAt: null }).exec();
    if (courses > 0) throw new ConflictException(AcademicsErrors.HAS_DEPENDENTS);
    await this.subjectModel.updateOne({ _id: subject._id }, { $set: buildSoftDeleteSet(actor._id) }).exec();
    return { message: AcademicsSuccessMessages.DELETED };
  }
}
