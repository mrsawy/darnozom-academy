import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, FilterQuery, Model, Types } from 'mongoose';
import { AcademicsErrors, AcademicsSuccessMessages, AgeRangeErrors, UserErrors } from '@darnozom/shared-types';
import { TrainingCourse } from 'src/academics/training-course/entities/training-course.entity';
import { buildSoftDeleteSet, withNotDeletedFilter } from 'src/utils/soft-delete';
import { AcademicsActor } from '../common/actor';
import { AgeRange } from 'src/age-range/entities/age-range.entity';
import { Group } from '../group/entities/group.entity';
import { CreateLevelDto, UpdateLevelDto } from './dto/level.dto';
import { Level } from './entities/level.entity';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));

export interface LevelAgeRange {
  _id: Types.ObjectId;
  nameEn: string;
  nameAr: string;
  minAge: number;
  maxAge?: number | null;
}

@Injectable()
export class LevelService {
  constructor(
    @InjectModel(Level.name) private readonly levelModel: Model<Level>,
    @InjectModel(TrainingCourse.name) private readonly courseModel: Model<TrainingCourse>,
    @InjectModel(AgeRange.name) private readonly ageRangeModel: Model<AgeRange>,
    @InjectModel(Group.name) private readonly groupModel: Model<Group>
  ) {}

  private async assertAgeRangesExist(ageRangeIds?: string[]) {
    if (!ageRangeIds?.length) return;
    const unique = [...new Set(ageRangeIds)];
    const found = await this.ageRangeModel.countDocuments(withNotDeletedFilter({ _id: { $in: unique.map((id) => oid(id)) } })).exec();
    if (found !== unique.length) throw new BadRequestException(AgeRangeErrors.AGE_RANGE_NOT_FOUND);
  }

  private async assertNameAvailable(actor: AcademicsActor, name: string, excludeId?: Types.ObjectId, session?: ClientSession) {
    const filter: FilterQuery<Level> = withNotDeletedFilter({ organizationId: oid(actor.organizationId), name });
    if (excludeId) filter._id = { $ne: excludeId };
    const query = this.levelModel.exists(filter);
    if (session) query.session(session);
    if (await query.exec()) throw new ConflictException(AcademicsErrors.LEVEL_NAME_ALREADY_EXISTS);
  }

  /** Attaches each level's age ranges (names + bounds) so clients never resolve them themselves. */
  async withAgeRanges<T extends { ageRangeIds?: Types.ObjectId[] }>(levels: T[]): Promise<(T & { ageRanges: LevelAgeRange[] })[]> {
    const ids = [...new Set(levels.flatMap((l) => (l.ageRangeIds ?? []).map(String)))];
    const ranges =
      ids.length > 0
        ? await this.ageRangeModel
            .find(withNotDeletedFilter({ _id: { $in: ids.map((id) => oid(id)) } }))
            .select('nameEn nameAr minAge maxAge')
            .lean<LevelAgeRange[]>()
            .exec()
        : [];
    const byId = new Map(ranges.map((r) => [String(r._id), r]));
    return levels.map((level) => ({
      ...level,
      ageRanges: (level.ageRangeIds ?? []).flatMap((id) => {
        const range = byId.get(String(id));
        return range ? [range] : [];
      }),
    }));
  }

  async findAll(actor: AcademicsActor) {
    if (!actor.organizationId) throw new BadRequestException(UserErrors.ORGANIZATION_ID_REQUIRED);
    const levels = await this.levelModel
      .find(withNotDeletedFilter({ organizationId: oid(actor.organizationId) }))
      // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query.prototype.sort, not Array#sort
      .sort({ order: 1, name: 1 })
      .lean()
      .exec();
    return this.withAgeRanges(levels);
  }

  async findOne(actor: AcademicsActor, id: string, session?: ClientSession) {
    const query = this.levelModel.findOne(withNotDeletedFilter({ _id: oid(id), organizationId: oid(actor.organizationId) })).lean();
    if (session) query.session(session);
    const level = await query.exec();
    if (!level) throw new NotFoundException(AcademicsErrors.LEVEL_NOT_FOUND);
    return level;
  }

  /** Finds a level by its exact name, creating it last when missing (used by imports and quick groups). */
  async findOrCreateByName(actor: AcademicsActor, name: string, session: ClientSession) {
    const existing = await this.levelModel
      .findOne(withNotDeletedFilter({ organizationId: oid(actor.organizationId), name: name.trim() }))
      .session(session)
      .lean()
      .exec();
    return existing ?? this.create(actor, { name }, session);
  }

  async create(actor: AcademicsActor, dto: CreateLevelDto, session?: ClientSession) {
    const organizationId = oid(actor.organizationId);
    const name = dto.name.trim();
    await this.assertNameAvailable(actor, name, undefined, session);
    await this.assertAgeRangesExist(dto.ageRangeIds);
    let order = dto.order;
    if (order === undefined) {
      const lastQuery = this.levelModel
        .findOne(withNotDeletedFilter({ organizationId }))
        // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query.prototype.sort, not Array#sort
        .sort({ order: -1 })
        .select('order')
        .lean<{ order: number } | null>();
      if (session) lastQuery.session(session);
      order = ((await lastQuery.exec())?.order ?? 0) + 1;
    }
    const data = {
      organizationId,
      name,
      order,
      ageRangeIds: [...new Set(dto.ageRangeIds)].map((id) => oid(id)),
      certificateRules: dto.certificateRules,
    };
    const created = session ? (await this.levelModel.create([data], { session }))[0] : await this.levelModel.create(data);
    return created.toObject();
  }

  async update(actor: AcademicsActor, id: string, dto: UpdateLevelDto) {
    const level = await this.findOne(actor, id);
    if (dto.name !== undefined) await this.assertNameAvailable(actor, dto.name.trim(), level._id);
    await this.assertAgeRangesExist(dto.ageRangeIds);
    const { ageRangeIds, ...rest } = dto;
    const changes = {
      ...rest,
      ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
      ...(ageRangeIds === undefined ? {} : { ageRangeIds: [...new Set(ageRangeIds)].map((rangeId) => oid(rangeId)) }),
    };
    return this.levelModel.findOneAndUpdate({ _id: level._id }, { $set: changes }, { new: true, runValidators: true }).lean().exec();
  }

  async remove(actor: AcademicsActor, id: string) {
    const level = await this.findOne(actor, id);
    const [courses, groups] = await Promise.all([
      this.courseModel.exists(withNotDeletedFilter({ levelId: level._id })).exec(),
      this.groupModel.exists(withNotDeletedFilter({ levelId: level._id })).exec(),
    ]);
    if (courses || groups) throw new ConflictException(AcademicsErrors.HAS_DEPENDENTS);
    await this.levelModel.updateOne({ _id: level._id }, { $set: buildSoftDeleteSet(actor._id) }).exec();
    return { message: AcademicsSuccessMessages.DELETED };
  }
}
