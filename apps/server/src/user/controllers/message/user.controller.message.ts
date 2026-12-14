import { Controller, UseGuards, BadRequestException, ConflictException, ForbiddenException, Inject, forwardRef } from '@nestjs/common';
import { UserService } from '../../services/user.service';
import { User } from '../../entities/user.entity';
import mongoose, { Connection, PaginateOptions } from 'mongoose';
import { InjectConnection } from '@nestjs/mongoose';
import { AuthGuard } from 'src/auth/guards/auth.guard';
import { RoleService } from 'src/role/role.service';
import { Ctx, MessagePattern, Payload } from '@nestjs/microservices';
import { IUserContext } from 'src/utils/types/IUserContext.interface';
import { RpcValidationPipe } from 'src/utils/RpcValidationPipe';
import { WalletService } from 'src/wallet/wallet.service';
import { convertObjectValuesToObjectId } from 'src/utils/ObjectId.utils';
import { ApplyRpcErrorHandling } from 'src/utils/docerators/error-handeling/class/ApplyRpcErrorHandling.decorator';
import { CreateUserDto } from '@darnozom/shared-types/dto';
import { OrganizationAccountService } from '../../services/organization-account.service';
import { AcademicsErrors, Actions, Roles, Subjects, UserErrors, UserStatus, UserSuccessMessages } from '@darnozom/shared-types';
import { RequirePermissionsGuard } from 'src/role/permission.decorator';
import { isValidAvailability } from 'src/academics/domain/time';
import { ExportUsersCsvDto, ImportUserCsvRowDto, type UserCsvExportPage } from '../../dto/user-csv.dto';

@Controller('user')
@ApplyRpcErrorHandling
export class UserControllerMessage {
  constructor(
    private readonly userService: UserService,
    private readonly roleService: RoleService,
    @Inject(forwardRef(() => WalletService)) private readonly walletService: WalletService,
    @InjectConnection() private readonly connection: Connection,
    private readonly organizationAccounts: OrganizationAccountService
  ) {}

  @MessagePattern('user.getOwnData')
  @UseGuards(AuthGuard)
  async findOwnData(@Ctx() context: IUserContext) {
    const user = context.userPayload;
    const { password: _password, ...userData } = user;
    if (user.roleName === Roles.GUEST) {
      const latestUser = await this.userService.findOne(context.userPayload._id.toString());
      const plain = latestUser.toObject({ virtuals: true }) as Record<string, unknown>;
      const { password: _password, ...latestUserData } = plain;
      return {
        message: UserSuccessMessages.USER_DATA_FETCHED,
        user: { ...latestUserData, ability: undefined },
      };
    }
    return {
      message: UserSuccessMessages.USER_DATA_FETCHED,
      user: { ...userData, ability: undefined },
    };
  }

  @MessagePattern('user.updateOwnData')
  @UseGuards(AuthGuard)
  async updateOwnData(
    @Ctx() context: IUserContext,
    @Payload(new RpcValidationPipe())
    payload: Partial<CreateUserDto>
  ) {
    const filter = { _id: new mongoose.Types.ObjectId(context.userPayload._id) };
    // Roles are never self-assigned here: roleName is set at onboarding, additionalRoles via users.setAdditionalRoles.
    const {
      preferredCurrency,
      roleName: _roleName,
      additionalRoles: _additionalRoles,
      ...rest
    } = payload as Partial<CreateUserDto> & {
      additionalRoles?: unknown;
    };
    const currencyChanged = preferredCurrency !== undefined && preferredCurrency !== context.userPayload.preferredCurrency;

    if (!currencyChanged) {
      return await this.userService.update(filter, rest);
    }

    // The wallet must switch currency (and convert its balance) together with the user.
    const session = await this.connection.startSession();
    try {
      let result: Awaited<ReturnType<UserService['update']>> | undefined;
      await session.withTransaction(async () => {
        await this.walletService.changeCurrency(context.userPayload.walletId, preferredCurrency, session);
        result = await this.userService.update(filter, { ...rest, preferredCurrency }, session);
      });
      return result;
    } finally {
      await session.endSession();
    }
  }

  @MessagePattern('users.getByOrganization')
  @UseGuards(AuthGuard)
  async getByOrganization(
    @Ctx() context: IUserContext,
    @Payload(new RpcValidationPipe())
    payload: {
      options: PaginateOptions;
      filters?: mongoose.RootFilterQuery<User>;
    }
  ) {
    if (!context.userPayload.organizationId) {
      throw new BadRequestException(UserErrors.ORGANIZATION_ID_REQUIRED);
    }
    return await this.userService.getByOrganization(context.userPayload.organizationId, payload.options, payload.filters);
  }

  @MessagePattern('users.getSingleUserByOrganization')
  @UseGuards(AuthGuard)
  async getSingleUserByOrganization(
    @Ctx() context: IUserContext,
    @Payload(new RpcValidationPipe())
    payload: { filters: mongoose.RootFilterQuery<User> }
  ) {
    const user = await this.userService.filterOne({
      ...convertObjectValuesToObjectId(payload.filters as Record<string, unknown>),
      authorization: undefined,
      organizationId: new mongoose.Types.ObjectId(context.userPayload.organizationId),
    });
    if (user.roleName === Roles.PARENT) {
      await user.populate('childUsers', '_id firstName lastName username email phone roleName');
    } else if (user.roleName == Roles.STUDENT) {
      await user.populate('parentUser', '_id firstName lastName username email phone roleName');
    }
    if (!user) throw new BadRequestException(UserErrors.USER_NOT_FOUND);
    const { password: _password, ...userData } = user.toObject();
    return userData;
  }

  // Create User by organization
  // @CheckSubscriptionLimit('usersPerSubscription')
  @UseGuards(AuthGuard)
  @MessagePattern('users.organizationCreateUser')
  async organizationCreateUser(
    @Ctx() context: IUserContext,
    @Payload(new RpcValidationPipe())
    payload: CreateUserDto
  ) {
    return this.createOrganizationUser(context, payload);
  }

  @MessagePattern('users.organizationExportCsv')
  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.USER }, { action: Actions.UPDATE, subject: Subjects.USER })
  async organizationExportCsv(
    @Ctx() context: IUserContext,
    @Payload(new RpcValidationPipe()) payload: ExportUsersCsvDto
  ): Promise<UserCsvExportPage> {
    const organizationId = context.userPayload.organizationId;
    if (!organizationId) throw new BadRequestException(UserErrors.ORGANIZATION_ID_REQUIRED);
    return this.userService.exportOrganizationUsersPage(organizationId, payload.cursor);
  }

  @MessagePattern('users.organizationImportCsvRow')
  @RequirePermissionsGuard({ action: Actions.CREATE, subject: Subjects.USER })
  async organizationImportCsvRow(@Ctx() context: IUserContext, @Payload(new RpcValidationPipe()) { user, availability }: ImportUserCsvRowDto) {
    const { country, ...payload } = user;
    const ability = context.userAbility;
    const assignsStaff = ![Roles.STUDENT, Roles.PARENT, Roles.INSTRUCTOR].includes(payload.roleName);
    const assignsOrganizationLead = [Roles.SUPER_ADMIN, Roles.OWNER].includes(payload.roleName);
    const isOrganizationLead = [Roles.SUPER_ADMIN, Roles.OWNER].includes(context.userPayload.roleName);
    if (
      payload.roleName === Roles.GUEST ||
      payload.roleName === Roles.PLATFORM_ADMIN ||
      (assignsStaff && !ability?.can(Actions.UPDATE, Subjects.ROLE)) ||
      (assignsOrganizationLead && !isOrganizationLead)
    ) {
      throw new ForbiddenException('csvRoleForbidden');
    }
    if (payload.status === UserStatus.DELETED) throw new BadRequestException('csvStatusInvalid');
    if (availability) {
      if (!ability?.can(Actions.UPDATE, Subjects.TEACHER_AVAILABILITY)) throw new ForbiddenException('csvAvailabilityForbidden');
      if (payload.roleName !== Roles.INSTRUCTOR || !isValidAvailability(availability.slots)) {
        throw new BadRequestException(AcademicsErrors.INVALID_AVAILABILITY);
      }
    }
    try {
      await this.createOrganizationUser(
        context,
        { ...payload, profile: { ...payload.profile, address: { ...payload.profile?.address, country } } },
        { availability }
      );
      return { status: 'imported' };
    } catch (error) {
      if (error instanceof ConflictException && error.message.startsWith(`${UserErrors.FIELD_VALUE_ALREADY_EXISTS}|`)) {
        return { status: 'duplicate', field: error.message.split('|')[1] };
      }
      throw error;
    }
  }

  // Keep raw transaction errors available to the CSV handler for duplicate classification.
  private readonly createOrganizationUser = async (
    context: IUserContext,
    payload: CreateUserDto,
    csv?: Pick<ImportUserCsvRowDto, 'availability'>
  ) => {
    if (payload.roleName === Roles.PLATFORM_ADMIN) {
      throw new BadRequestException(UserErrors.CANNOT_ASSIGN_PLATFORM_ADMIN);
    }

    const session = await this.connection.startSession();
    try {
      session.startTransaction();

      const organizationId = context.userPayload.organizationId;
      if (!organizationId) {
        throw new BadRequestException(UserErrors.ORGANIZATION_ID_REQUIRED);
      }
      await this.organizationAccounts.assertCapacity(String(organizationId), csv ? 1 : 0, payload.roleName === Roles.PARENT ? 1 : 0);
      if (csv) {
        await this.userService.validateCsvUserRelationships(payload, organizationId, session);
      }
      const createdUser = await this.organizationAccounts.create(
        new mongoose.Types.ObjectId(organizationId),
        csv ? payload : convertObjectValuesToObjectId(payload),
        session
      );
      if (csv?.availability) {
        await this.userService.createCsvAvailability(organizationId, createdUser._id, csv.availability, session);
      }

      await session.commitTransaction();
      return createdUser;
    } finally {
      if (session.inTransaction()) await session.abortTransaction();
      await session.endSession();
    }
  };

  @MessagePattern('users.organizationUpdateUser')
  @UseGuards(AuthGuard)
  async organizationUpdateUser(
    @Ctx() context: IUserContext,
    @Payload(new RpcValidationPipe())
    payload: { userId: string; userData: Partial<CreateUserDto> }
  ) {
    if (payload.userData.roleName === Roles.PLATFORM_ADMIN) {
      throw new BadRequestException(UserErrors.CANNOT_ASSIGN_PLATFORM_ADMIN);
    }

    // additionalRoles only through users.setAdditionalRoles (UPDATE ROLE guard + role-mix rules).
    const { additionalRoles: _additionalRoles, ...userData } = payload.userData as Partial<CreateUserDto> & { additionalRoles?: unknown };
    return await this.userService.update(
      {
        _id: new mongoose.Types.ObjectId(payload.userId),
        organizationId: new mongoose.Types.ObjectId(context.userPayload.organizationId),
      },
      userData
    );
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.ROLE })
  @MessagePattern('users.setAdditionalRoles')
  @UseGuards(AuthGuard)
  async setAdditionalRoles(@Ctx() context: IUserContext, @Payload() payload: { userId: string; additionalRoles: string[] }) {
    return this.userService.setAdditionalRoles(
      String(context.userPayload.organizationId),
      payload.userId,
      Array.isArray(payload.additionalRoles) ? payload.additionalRoles : []
    );
  }

  @MessagePattern('users.completeOrganizationOnboarding')
  @UseGuards(AuthGuard)
  async completeOrganizationOnboarding(@Ctx() context: IUserContext) {
    return await this.userService.completeOrganizationOnboarding(context.userPayload._id.toString());
  }

  @MessagePattern('users.organizationDeleteUser')
  @UseGuards(AuthGuard)
  async organizationDeleteUser(
    @Ctx() context: IUserContext,
    @Payload(new RpcValidationPipe())
    payload: { userId: string }
  ) {
    const organizationId = context.userPayload.organizationId;
    if (!organizationId) {
      throw new BadRequestException(UserErrors.ORGANIZATION_ID_REQUIRED);
    }
    const result = await this.userService.delete(
      {
        _id: new mongoose.Types.ObjectId(payload.userId),
        organizationId: new mongoose.Types.ObjectId(organizationId),
      },
      context.userPayload._id?.toString()
    );

    if (result.deletedCount == 0) throw new BadRequestException(UserErrors.USER_NOT_FOUND);

    return result;
  }
}
