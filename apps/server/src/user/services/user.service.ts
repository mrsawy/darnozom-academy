import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import mongoose, { ClientSession, Model, PaginateModel, PaginateOptions, Types } from 'mongoose';
import { TeacherAvailability } from 'src/academics/teacher-availability/entities/teacher-availability.entity';
import type { PutAvailabilityDto } from 'src/academics/teacher-availability/dto/teacher-availability.dto';
import type { UserCsvExportPage } from '../dto/user-csv.dto';
import { User, UserDocument } from '../entities/user.entity';
import * as bcrypt from 'bcrypt';
import { handleError } from '../../utils/errorHandling';
import { fuzzyUserIds } from '../utils/fuzzy-user-search';
import { CreateUserDto, UpdateUserDto } from '@darnozom/shared-types/dto';
import { AcademicsErrors, getAdditionalRolesViolation, Roles, UserErrors, UserSuccessMessages } from '@darnozom/shared-types';
import { INSTRUCTOR_CATEGORY_CHANGED_EVENT, InstructorCategoryChangedEvent } from '../../category/events/category-count.events';
import { USER_CREATED_FOR_AI_EVENT, UserCreatedForAiEvent } from '../../ai-subscription/events/user-created-for-ai.event';
import { NOT_DELETED_USER_FILTER, withNotDeletedUserFilter } from '../utils/not-deleted-user.filter';
import { buildSoftDeleteSet } from 'src/utils/soft-delete';

const saltRounds = 10;

// Type assertion for bcrypt to avoid unsafe member access errors
const bcryptTyped = bcrypt as { hash: (data: string, saltOrRounds: number) => Promise<string> };

// Helper function to hash passwords with proper typing
async function hashPassword(password: string): Promise<string> {
  return await bcryptTyped.hash(password, saltRounds);
}

@Injectable()
export class UserService {
  private readonly logger = new Logger(UserService.name);

  constructor(
    @InjectModel(User.name) private readonly userModel: PaginateModel<User>,
    private readonly eventEmitter: EventEmitter2,
    @InjectModel(TeacherAvailability.name) private readonly availabilityModel: Model<TeacherAvailability>
  ) {}

  async exportOrganizationUsersPage(organizationId: Types.ObjectId, cursor?: string): Promise<UserCsvExportPage> {
    const pageSize = 200;
    const users = await this.userModel
      .find(withNotDeletedUserFilter({ organizationId, ...(cursor ? { _id: { $gt: new Types.ObjectId(cursor) } } : {}) }))
      // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query#sort, not Array#sort
      .sort({ _id: 1 })
      .limit(pageSize + 1)
      .select('firstName lastName username email phone roleName status profile preferences parentUserId childUsersIds categoriesIds ageRangesIds')
      .lean()
      .exec();
    const hasMore = users.length > pageSize;
    const page = users.slice(0, pageSize);
    const availability = await this.availabilityModel
      .find({ organizationId, teacherId: { $in: page.filter((user) => user.roleName === Roles.INSTRUCTOR).map((user) => user._id) } })
      .select('teacherId timezone slots')
      .lean()
      .exec();
    const availabilityByTeacher = new Map(availability.map(({ teacherId, timezone, slots }) => [String(teacherId), { timezone, slots }]));
    return {
      rows: page.map((user) => ({
        ...user,
        country: user.profile?.address?.country,
        availability: availabilityByTeacher.get(String(user._id)),
      })),
      nextCursor: hasMore ? String(page.at(-1)?._id) : null,
    };
  }

  async validateCsvUserRelationships(user: CreateUserDto, organizationId: Types.ObjectId, session: ClientSession) {
    const { roleName, parentUserId, childUsersIds } = user;
    if (parentUserId == null && childUsersIds == null) return;
    const ids = parentUserId == null ? (childUsersIds ?? []) : [parentUserId];
    if (ids.length === 0) return;
    if (
      (parentUserId != null && roleName !== Roles.STUDENT) ||
      (childUsersIds?.length && roleName !== Roles.PARENT) ||
      ids.some((id) => !mongoose.isObjectIdOrHexString(id))
    ) {
      throw new BadRequestException('csvInvalidRelationships');
    }
    const count = await this.userModel
      .countDocuments(
        withNotDeletedUserFilter({
          _id: { $in: ids },
          organizationId,
          roleName: roleName === Roles.STUDENT ? Roles.PARENT : Roles.STUDENT,
        })
      )
      .session(session);
    if (count !== new Set(ids.map((id) => String(id).toLowerCase())).size) {
      throw new BadRequestException('csvInvalidRelationships');
    }
  }

  async createCsvAvailability(organizationId: Types.ObjectId, teacherId: Types.ObjectId, availability: PutAvailabilityDto, session: ClientSession) {
    await this.availabilityModel.create([{ organizationId, teacherId, ...availability }], { session });
  }

  async create(createUserDto: CreateUserDto & { organizationId?: mongoose.Types.ObjectId }, session?: ClientSession, deferEvents = false) {
    try {
      const hashedPassword = createUserDto.password ? await hashPassword(createUserDto.password) : undefined;

      const createdUser = new this.userModel({
        ...createUserDto,
        ...(hashedPassword === undefined ? {} : { password: hashedPassword }),
      });
      await createdUser.save({ session });

      if (!deferEvents) this.notifyCreated(createdUser);

      return createdUser;
    } catch (error: unknown) {
      this.logger.error(error instanceof Error ? (error.stack ?? error.message) : error);

      if (error && typeof error === 'object' && 'code' in error && error.code === 11_000 && 'keyValue' in error) {
        const errorObj = error as { keyValue: Record<string, unknown> };
        const field = Object.keys(errorObj.keyValue)[0];
        const value = String(errorObj.keyValue[field]);
        throw new ConflictException(`${UserErrors.FIELD_VALUE_ALREADY_EXISTS}|${field}|${value}`);
      }
      throw new InternalServerErrorException(UserErrors.FAILED_TO_CREATE_USER);
    }
  }

  notifyCreated(user: Pick<User, '_id' | 'roleName' | 'categoriesIds'>) {
    if (user.roleName === Roles.INSTRUCTOR && user.categoriesIds?.length) {
      this.eventEmitter.emit(
        INSTRUCTOR_CATEGORY_CHANGED_EVENT,
        new InstructorCategoryChangedEvent(user.categoriesIds.map(String), [], String(user._id))
      );
    }
    this.eventEmitter.emit(USER_CREATED_FOR_AI_EVENT, new UserCreatedForAiEvent(String(user._id)));
  }

  findAll() {
    return 'This action returns all user';
  }

  async findOne(identifier: string) {
    let foundedUser: UserDocument | null = null;

    foundedUser = await (mongoose.Types.ObjectId.isValid(identifier)
      ? this.userModel
          .findOne(withNotDeletedUserFilter({ _id: identifier }))
          .populate({
            path: 'role',
            model: 'Role',
            localField: 'roleName',
            foreignField: 'name',
          })
          .populate('organization')
          .populate('wallet')
      : this.userModel
          .findOne(
            withNotDeletedUserFilter({
              $or: [{ email: identifier }, { username: identifier }, { phone: identifier }],
            })
          )
          .populate({
            path: 'role',
            model: 'Role',
            localField: 'role',
            foreignField: 'name',
          })
          .populate('organization')
          .populate('wallet'));
    if (!foundedUser) throw new NotFoundException(UserErrors.USER_NOT_FOUND);

    return foundedUser;
  }

  async filterOne(filters: mongoose.RootFilterQuery<User>) {
    const f = { ...filters } as mongoose.RootFilterQuery<User> & { _id?: string | mongoose.Types.ObjectId };
    if (f._id && typeof f._id === 'string') {
      f._id = new mongoose.Types.ObjectId(f._id);
    }
    const queryFilter: mongoose.FilterQuery<User> = withNotDeletedUserFilter(f as mongoose.FilterQuery<User>);
    const foundedUser = await this.userModel
      .findOne(queryFilter)
      .populate({
        path: 'role',
        model: 'Role',
        localField: 'role',
        foreignField: 'name',
      })
      .populate('organization')
      .populate('wallet')
      .populate('categories');
    if (!foundedUser) throw new NotFoundException(UserErrors.USER_NOT_FOUND);

    if (foundedUser.roleName === Roles.PARENT) {
      await foundedUser.populate('childUsers', '_id firstName lastName username email phone roleName');
    } else if (foundedUser.roleName == Roles.STUDENT) {
      await foundedUser.populate('parentUser', '_id firstName lastName username email phone roleName');
    } else if (foundedUser.roleName === Roles.INSTRUCTOR) {
      await foundedUser.populate('categories', '_id name');
    }

    return foundedUser;
  }

  async update(filters: mongoose.RootFilterQuery<User>, updateUserDto: UpdateUserDto, session?: mongoose.ClientSession) {
    try {
      if (updateUserDto.password) {
        updateUserDto.password = await hashPassword(updateUserDto.password);
        (updateUserDto as UpdateUserDto & { passwordLastUpdated?: Date }).passwordLastUpdated = new Date();
      }

      // Snapshot for instructor category event
      let existingUser: User | null = null;
      if (updateUserDto.categoriesIds !== undefined) {
        existingUser = (await this.userModel
          .findOne(withNotDeletedUserFilter(filters as mongoose.FilterQuery<User>))
          .lean()
          .exec()) as unknown as User | null;
      }

      const result = await this.userModel.updateOne(
        withNotDeletedUserFilter(filters as mongoose.FilterQuery<User>),
        { $set: updateUserDto },
        { session }
      );
      if (result.matchedCount === 0) {
        throw new NotFoundException(UserErrors.USER_NOT_FOUND);
      }

      // Emit instructor category changed if categoriesIds were updated
      if (updateUserDto.categoriesIds !== undefined && existingUser && existingUser.roleName === Roles.INSTRUCTOR) {
        const oldCatIds = (existingUser.categoriesIds ?? []).map(String);
        const newCatIds = updateUserDto.categoriesIds.map(String);
        const oldSet = new Set(oldCatIds);
        const newSet = new Set(newCatIds);
        const added = newCatIds.filter((id) => !oldSet.has(id));
        const removed = oldCatIds.filter((id) => !newSet.has(id));
        const userId = (existingUser as unknown as { _id: mongoose.Types.ObjectId })._id.toString();
        if (added.length > 0 || removed.length > 0) {
          this.eventEmitter.emit(INSTRUCTOR_CATEGORY_CHANGED_EVENT, new InstructorCategoryChangedEvent(added, removed, userId));
        }
      }

      if (result.modifiedCount === 0) {
        return {
          message: UserSuccessMessages.USER_MATCHED_NO_CHANGES,
          updated: false,
        };
      }

      return {
        message: UserSuccessMessages.USER_UPDATED_SUCCESSFULLY,
        updated: true,
      };
    } catch (error: unknown) {
      if (error instanceof Error) {
        handleError(error);
      } else {
        handleError(String(error));
      }
    }
  }

  /**
   * Soft-deletes a user by setting `deletedAt` / `deletedById` and clearing active session tokens
   * so existing JWTs stop resolving. Returns `{ deletedCount }` for callers that
   * previously relied on `deleteOne`.
   */
  async delete(filters: mongoose.RootFilterQuery<User>, deletedById?: string | mongoose.Types.ObjectId | null) {
    const result = await this.userModel.updateOne(withNotDeletedUserFilter(filters as mongoose.FilterQuery<User>), {
      $set: {
        ...buildSoftDeleteSet(deletedById),
        activeSessionId: null,
        activeRefreshTokenId: null,
        previousRefreshTokenId: null,
        refreshTokenRotatedAt: null,
        sessions: [],
      },
    });
    return {
      acknowledged: result.acknowledged,
      deletedCount: result.modifiedCount,
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
    };
  }

  /**
   * Promotes a GUEST user (created via Google OAuth before onboarding) to STUDENT.
   * Called after a successful payment so the user is only promoted once money is confirmed.
   * Idempotent: if the user is already non-GUEST the call is a no-op.
   */
  async promoteGuestToStudent(userId: string, session?: ClientSession): Promise<UserDocument> {
    const user = await this.userModel.findOne(withNotDeletedUserFilter({ _id: userId })).session(session ?? null);
    if (!user) throw new BadRequestException(UserErrors.USER_NOT_FOUND);
    if (user.roleName !== Roles.GUEST) return user;
    user.roleName = Roles.STUDENT;
    user.onboardingComplete = true;
    await user.save({ session });
    return user;
  }

  async getByOrganization(
    organizationId: mongoose.Types.ObjectId,
    options: PaginateOptions & { search?: string },
    filters?: mongoose.RootFilterQuery<User>
  ) {
    const queryFilters: mongoose.RootFilterQuery<User> = filters ?? {};
    const organizationIdObj = new mongoose.Types.ObjectId(organizationId);
    // Object.assign avoids Promise-like inference from spread; Record<string, unknown> allows $or (RootFilterQuery unions with Query)
    const paginateQuery = Object.assign({}, queryFilters, {
      organizationId: organizationIdObj,
      ...NOT_DELETED_USER_FILTER,
    }) as mongoose.RootFilterQuery<User> & Record<string, unknown>;

    if (options.search?.trim()) {
      // Typos allowed: the users of this organization (within the other filters) that fit the text.
      const ids = await fuzzyUserIds(this.userModel, paginateQuery, options.search, 1000);
      paginateQuery.$and = [...((paginateQuery.$and as unknown[] | undefined) ?? []), { _id: { $in: ids } }];
    }

    const { search: _search, ...restOptions } = options;
    const paginateOptions: PaginateOptions = {
      ...restOptions,
      sort: options.sort ?? { createdAt: -1 },
    };

    const [result, roleCountsAgg] = await Promise.all([
      this.userModel.paginate(paginateQuery, paginateOptions),
      this.userModel.aggregate<{ _id: Roles; count: number }>([{ $match: paginateQuery }, { $group: { _id: '$roleName', count: { $sum: 1 } } }]),
    ]);

    // Manually populate 'role' virtuals for paginated docs
    result.docs = await this.userModel.populate(result.docs, { path: 'role' });

    const roleCounts = Object.fromEntries(Object.values(Roles).map((role) => [role, 0])) as Record<Roles, number>;

    let totalStudents = 0;
    let totalParents = 0;
    let totalAdmins = 0;
    let totalInstructors = 0;

    for (const { _id: roleName, count } of roleCountsAgg) {
      roleCounts[roleName] = count;
      switch (roleName) {
        case Roles.STUDENT: {
          totalStudents = count;
          break;
        }
        case Roles.PARENT: {
          totalParents = count;
          break;
        }
        case Roles.ADMIN:
        case Roles.SUPER_ADMIN: {
          totalAdmins += count;
          break;
        }
        case Roles.INSTRUCTOR: {
          {
            totalInstructors = count;
            // No default
          }
          break;
        }
      }
    }

    return {
      ...result,
      totalStudents,
      totalParents,
      totalAdmins,
      totalInstructors,
      roleCounts,
    };
  }

  async completeOrganizationOnboarding(userId: string) {
    const user = await this.userModel.findOne(withNotDeletedUserFilter({ _id: userId }));
    if (!user) throw new NotFoundException(UserErrors.USER_NOT_FOUND);
    if (user.roleName !== Roles.SUPER_ADMIN) {
      throw new ForbiddenException(UserErrors.ONLY_SUPER_ADMIN_CAN_COMPLETE_ORG_ONBOARDING);
    }
    if (user.organizationOnboarded !== true) {
      user.organizationOnboarded = true;
      await user.save();
    }
    const { password: _password, ...userData } = user.toObject({ virtuals: true });
    return {
      message: UserSuccessMessages.ORGANIZATION_ONBOARDING_COMPLETED,
      user: userData,
    };
  }

  async setAdditionalRoles(organizationId: string, userId: string, additionalRoles: string[]): Promise<{ additionalRoles: Roles[] }> {
    const target = await this.userModel
      .findOne({ _id: new mongoose.Types.ObjectId(userId), organizationId: new mongoose.Types.ObjectId(organizationId), deletedAt: null })
      .lean()
      .exec();
    if (!target) throw new NotFoundException(AcademicsErrors.USER_NOT_FOUND_IN_ORGANIZATION);
    if (getAdditionalRolesViolation(target.roleName, additionalRoles) !== null) {
      throw new BadRequestException(AcademicsErrors.ADDITIONAL_ROLES_INVALID);
    }
    await this.userModel.updateOne({ _id: target._id }, { $set: { additionalRoles } }).exec();
    return { additionalRoles: additionalRoles as Roles[] };
  }
}
