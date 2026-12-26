import { Controller, ForbiddenException } from '@nestjs/common';
import { Ctx, MessagePattern, Payload } from '@nestjs/microservices';
import { Actions, Roles, Subjects } from '@darnozom/shared-types';
import type { PermissionDto } from '../../dto/permission.dto';
import { RpcValidationPipe } from 'src/utils/RpcValidationPipe';
import { ApplyRpcErrorHandling } from 'src/utils/docerators/error-handeling/class/ApplyRpcErrorHandling.decorator';
import { IUserContext } from 'src/utils/types/IUserContext.interface';
import { RequirePermissionsGuard } from '../../permission.decorator';
import { RoleService } from '../../role.service';
import { CreateRoleDto } from '../../dto/create-role.dto';
import { UpdateRoleDto } from '../../dto/update-role.dto';

const MANAGE_ROLES = { action: Actions.MANAGE, subject: Subjects.ROLE };

// Plain functions, not methods: @ApplyRpcErrorHandling wraps every method in an async function, which would
// turn a synchronous check into a floating promise.
const FULL_ACCESS_ROLES: readonly Roles[] = [Roles.PLATFORM_ADMIN, Roles.SUPER_ADMIN];

function hasFullAccess(context: IUserContext) {
  const role = context.userPayload?.roleName;
  return role !== undefined && FULL_ACCESS_ROLES.includes(role);
}

function assertCanTouchRole(roleName: Roles | undefined, context: IUserContext) {
  if (roleName !== undefined && FULL_ACCESS_ROLES.includes(roleName) && !hasFullAccess(context)) {
    throw new ForbiddenException('Only a platform or super admin can change a full-access role');
  }
}

const CONCRETE_ACTIONS = [Actions.CREATE, Actions.READ, Actions.UPDATE, Actions.DELETE];

/** Anyone but a platform admin can only hand out permissions they hold themselves (and never the wildcard subject). */
function assertCanGrant(permissions: PermissionDto[] | undefined, context: IUserContext) {
  if (hasFullAccess(context)) return;
  const ability = context.userAbility ?? context.userPayload?.ability;
  for (const { action, subject } of permissions ?? []) {
    const actions = action === Actions.MANAGE ? CONCRETE_ACTIONS : [action];
    if (subject === Subjects.ALL || !actions.every((act) => ability?.can(act, subject))) {
      throw new ForbiddenException(`You cannot grant ${action} on ${subject}`);
    }
  }
}

/**
 * Roles are shared by every academy, so managing them needs the ROLE permission (platform admins, and the
 * academy admin roles that hold it). The platform's own role stays editable by platform admins only, so
 * nobody can grant themselves platform-level access.
 */
@Controller()
@ApplyRpcErrorHandling
export class RoleControllerMessage {
  constructor(private readonly roleService: RoleService) {}

  @RequirePermissionsGuard(MANAGE_ROLES)
  @MessagePattern('role.findAll')
  async findAll(@Ctx() context: IUserContext) {
    const { organizationId } = context.userPayload ?? {};
    return this.roleService.findAllWithUserCounts(hasFullAccess(context) ? undefined : organizationId?.toString());
  }

  /** Role names only, for the Users sidebar entries: anyone who can read users may list them. */
  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.USER })
  @MessagePattern('role.listNames')
  async listNames() {
    return this.roleService.findNames();
  }

  @RequirePermissionsGuard(MANAGE_ROLES)
  @MessagePattern('role.findOne')
  async findOne(@Payload(new RpcValidationPipe()) payload: { id: string }) {
    return this.roleService.findOne(payload.id);
  }

  @RequirePermissionsGuard(MANAGE_ROLES)
  @MessagePattern('role.create')
  async create(@Payload(new RpcValidationPipe()) payload: CreateRoleDto, @Ctx() context: IUserContext) {
    assertCanTouchRole(payload.name, context);
    assertCanGrant(payload.permissions, context);
    return this.roleService.create(payload);
  }

  @RequirePermissionsGuard(MANAGE_ROLES)
  @MessagePattern('role.update')
  async update(@Payload(new RpcValidationPipe()) payload: { id: string; data: UpdateRoleDto }, @Ctx() context: IUserContext) {
    assertCanTouchRole((await this.roleService.findOne(payload.id)).name, context);
    assertCanGrant(payload.data.permissions, context);
    return this.roleService.update(payload.id, payload.data);
  }

  @RequirePermissionsGuard(MANAGE_ROLES)
  @MessagePattern('role.delete')
  async remove(@Payload(new RpcValidationPipe()) payload: { id: string }, @Ctx() context: IUserContext) {
    assertCanTouchRole((await this.roleService.findOne(payload.id)).name, context);
    return this.roleService.remove(payload.id);
  }
}
