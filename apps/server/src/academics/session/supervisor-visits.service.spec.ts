import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AcademicsErrors, AttendanceSource, PresenceRole, Roles } from '@darnozom/shared-types';
import { mockQuery } from '__test__/academics/mock-query';
import { AcademicsActor } from '../common/actor';
import { SupervisorVisitsService } from './supervisor-visits.service';

const ORG = '64b0000000000000000000bb';
const id = (n: number) => new Types.ObjectId(`64b0000000000000000000${String(n).padStart(2, '0')}`);
const SESSION = id(11);
const GROUP = id(10);
const SUPERVISOR = id(5);
const PRESENCE = id(41);
const NOW = new Date('2026-12-24T18:00:00Z');

const actorOf = (roleName: Roles, _id = String(id(90))): AcademicsActor => ({ _id, organizationId: ORG, roleName, additionalRoles: [] });
const admin = actorOf(Roles.ADMIN);

const row = (over: Record<string, unknown> = {}) => ({
  _id: PRESENCE,
  sessionId: SESSION,
  groupId: GROUP,
  userId: SUPERVISOR,
  firstJoinedAt: new Date('2026-12-24T14:05:00Z'),
  lastSeenAt: new Date('2026-12-24T14:35:00Z'),
  segments: [{ joinedAt: new Date('2026-12-24T14:05:00Z'), leftAt: new Date('2026-12-24T14:35:00Z') }],
  source: AttendanceSource.AUTO,
  ...over,
});

function setup(opts: { rows?: unknown[]; existing?: unknown; groupSupervisor?: Types.ObjectId | null } = {}) {
  const presenceModel = {
    find: jest.fn().mockReturnValue(mockQuery(opts.rows ?? [row()])),
    findOne: jest.fn().mockReturnValue(mockQuery(opts.existing ?? null)),
    updateOne: jest.fn().mockImplementation(() => mockQuery({ matchedCount: 1, modifiedCount: 1 })),
    create: jest.fn().mockResolvedValue({ _id: PRESENCE }),
  };
  const sessionModel = {
    findOne: jest.fn().mockReturnValue(mockQuery({ _id: SESSION, groupId: GROUP })),
    find: jest.fn().mockReturnValue(
      mockQuery([{ _id: SESSION, sequence: 3, startsAt: new Date('2026-12-24T14:00:00Z'), endsAt: new Date('2026-12-24T15:00:00Z') }])
    ),
  };
  const groupModel = {
    findOne: jest.fn().mockReturnValue(mockQuery({ supervisorId: opts.groupSupervisor === undefined ? SUPERVISOR : opts.groupSupervisor })),
    find: jest.fn().mockReturnValue(mockQuery([{ _id: GROUP, program: { name: 'Quran' } }])),
  };
  const userModel = { find: jest.fn().mockReturnValue(mockQuery([{ _id: SUPERVISOR, firstName: 'Omar', lastName: 'S' }])) };
  const service = new SupervisorVisitsService(presenceModel as never, sessionModel as never, groupModel as never, userModel as never);
  return { service, presenceModel, sessionModel, groupModel, userModel };
}

describe('SupervisorVisitsService is admin only', () => {
  const forbidden = new ForbiddenException(AcademicsErrors.ATTENDANCE_NOT_ALLOWED);
  const payload = { sessionId: String(SESSION), userId: String(SUPERVISOR), joinedAt: '2026-12-24T14:00:00Z', leftAt: '2026-12-24T14:30:00Z' };

  it.each([
    ['the visited group supervisor', actorOf(Roles.SUPERVISOR, String(SUPERVISOR))],
    ['a manager', actorOf(Roles.MANAGER)],
    ['an instructor', actorOf(Roles.INSTRUCTOR)],
    ['an accountant', actorOf(Roles.ACCOUNTANT)],
  ])('rejects %s for list, add, edit and remove without touching the database', async (_name, who) => {
    const ctx = setup();
    await expect(ctx.service.list(who, {})).rejects.toThrow(forbidden);
    await expect(ctx.service.add(who, payload, NOW)).rejects.toThrow(forbidden);
    await expect(ctx.service.edit(who, { id: String(PRESENCE), joinedAt: payload.joinedAt, leftAt: payload.leftAt }, NOW)).rejects.toThrow(forbidden);
    await expect(ctx.service.remove(who, String(PRESENCE), NOW)).rejects.toThrow(forbidden);
    expect(ctx.presenceModel.find).not.toHaveBeenCalled();
    expect(ctx.presenceModel.updateOne).not.toHaveBeenCalled();
    expect(ctx.presenceModel.create).not.toHaveBeenCalled();
  });

  it.each([Roles.ADMIN, Roles.SUPER_ADMIN, Roles.PLATFORM_ADMIN])('lets %s list', async (role) => {
    const { service } = setup();
    await expect(service.list(actorOf(role), {})).resolves.toHaveLength(1);
  });
});

describe('SupervisorVisitsService.list', () => {
  it('scopes to supervisor rows of the organization that were not removed, with the filters', async () => {
    const { service, presenceModel } = setup();
    await service.list(admin, { supervisorId: String(SUPERVISOR), groupId: String(GROUP), from: '2026-12-01T00:00:00Z', to: '2027-01-01T00:00:00Z' });
    expect(presenceModel.find.mock.calls[0][0]).toEqual({
      organizationId: new Types.ObjectId(ORG),
      role: PresenceRole.SUPERVISOR,
      removedAt: null,
      userId: SUPERVISOR,
      groupId: GROUP,
      firstJoinedAt: { $gte: new Date('2026-12-01T00:00:00Z'), $lt: new Date('2027-01-01T00:00:00Z') },
    });
  });

  it('returns who, which group and session, the times and minutes', async () => {
    const { service } = setup();
    const [visit] = await service.list(admin, {});
    expect(visit).toEqual({
      id: String(PRESENCE),
      sessionId: String(SESSION),
      groupId: String(GROUP),
      userId: String(SUPERVISOR),
      userName: 'Omar S',
      groupName: 'Quran',
      sequence: 3,
      sessionStartsAt: new Date('2026-12-24T14:00:00Z'),
      joinedAt: new Date('2026-12-24T14:05:00Z'),
      leftAt: new Date('2026-12-24T14:35:00Z'),
      minutes: 30,
      source: 'AUTO',
    });
  });

  it('shows an edited visit with the correction applied', async () => {
    const edited = row({ override: { joinedAt: new Date('2026-12-24T14:00:00Z'), leftAt: new Date('2026-12-24T14:50:00Z'), note: 'left tab open' } });
    const { service } = setup({ rows: [edited] });
    const [visit] = await service.list(admin, {});
    expect(visit).toMatchObject({ minutes: 50, source: 'EDITED', note: 'left tab open' });
  });
});

describe('SupervisorVisitsService.edit', () => {
  it('stores an override and never touches the raw segments', async () => {
    const { service, presenceModel } = setup();
    await service.edit(admin, { id: String(PRESENCE), joinedAt: '2026-12-24T14:00:00Z', leftAt: '2026-12-24T14:45:00Z', note: ' stayed ' }, NOW);
    const [filter, update] = presenceModel.updateOne.mock.calls[0];
    expect(filter).toEqual({ _id: PRESENCE, organizationId: new Types.ObjectId(ORG), role: PresenceRole.SUPERVISOR, removedAt: null });
    expect(update.$set).toEqual({
      override: {
        joinedAt: new Date('2026-12-24T14:00:00Z'),
        leftAt: new Date('2026-12-24T14:45:00Z'),
        note: 'stayed',
        editedBy: new Types.ObjectId(admin._id),
        editedAt: NOW,
      },
    });
    expect(Object.keys(update)).toEqual(['$set']);
    expect(Object.keys(update.$set)).toEqual(['override']);
  });

  it('rejects a visit that ends before it starts', async () => {
    const { service, presenceModel } = setup();
    await expect(service.edit(admin, { id: String(PRESENCE), joinedAt: '2026-12-24T14:45:00Z', leftAt: '2026-12-24T14:00:00Z' }, NOW)).rejects.toThrow(
      new ConflictException(AcademicsErrors.PRESENCE_INVALID)
    );
    expect(presenceModel.updateOne).not.toHaveBeenCalled();
  });

  it('404s a visit that does not exist, was removed, or is in another organization', async () => {
    const { service, presenceModel } = setup();
    presenceModel.updateOne.mockImplementation(() => mockQuery({ matchedCount: 0, modifiedCount: 0 }));
    await expect(service.edit(admin, { id: String(PRESENCE), joinedAt: '2026-12-24T14:00:00Z', leftAt: '2026-12-24T14:45:00Z' }, NOW)).rejects.toThrow(
      new NotFoundException(AcademicsErrors.PRESENCE_NOT_FOUND)
    );
  });
});

describe('SupervisorVisitsService.remove', () => {
  it('only marks the row as removed, with who and when, and keeps it in the database', async () => {
    const { service, presenceModel } = setup();
    await service.remove(admin, String(PRESENCE), NOW);
    const [, update] = presenceModel.updateOne.mock.calls[0];
    expect(update).toEqual({ $set: { removedAt: NOW, removedBy: new Types.ObjectId(admin._id) } });
  });

  it('404s when nothing matches (already removed)', async () => {
    const { service, presenceModel } = setup();
    presenceModel.updateOne.mockImplementation(() => mockQuery({ matchedCount: 0, modifiedCount: 0 }));
    await expect(service.remove(admin, String(PRESENCE), NOW)).rejects.toThrow(NotFoundException);
  });
});

describe('SupervisorVisitsService.add', () => {
  const payload = { sessionId: String(SESSION), userId: String(SUPERVISOR), joinedAt: '2026-12-24T14:00:00Z', leftAt: '2026-12-24T14:30:00Z' };

  it('creates a MANUAL supervisor presence with one segment for the supervisor of the session group', async () => {
    const { service, presenceModel } = setup();
    await service.add(admin, payload, NOW);
    expect(presenceModel.create).toHaveBeenCalledWith({
      organizationId: new Types.ObjectId(ORG),
      groupId: GROUP,
      sessionId: SESSION,
      userId: SUPERVISOR,
      role: PresenceRole.SUPERVISOR,
      firstJoinedAt: new Date('2026-12-24T14:00:00Z'),
      lastSeenAt: new Date('2026-12-24T14:30:00Z'),
      segments: [{ joinedAt: new Date('2026-12-24T14:00:00Z'), leftAt: new Date('2026-12-24T14:30:00Z') }],
      source: AttendanceSource.MANUAL,
      override: null,
    });
  });

  it('refuses someone who is not the supervisor of that group', async () => {
    const { service, presenceModel } = setup({ groupSupervisor: id(77) });
    await expect(service.add(admin, payload, NOW)).rejects.toThrow(new ConflictException(AcademicsErrors.PRESENCE_INVALID));
    expect(presenceModel.create).not.toHaveBeenCalled();
  });

  it('refuses a second visit for the same supervisor and session, but revives a removed one', async () => {
    const active = setup({ existing: { _id: PRESENCE, removedAt: null } });
    await expect(active.service.add(admin, payload, NOW)).rejects.toThrow(ConflictException);
    expect(active.presenceModel.create).not.toHaveBeenCalled();

    const removed = setup({ existing: { _id: PRESENCE, removedAt: new Date('2026-12-20T10:00:00Z') } });
    await removed.service.add(admin, payload, NOW);
    expect(removed.presenceModel.create).not.toHaveBeenCalled();
    const [filter, update] = removed.presenceModel.updateOne.mock.calls[0];
    expect(filter).toEqual({ _id: PRESENCE });
    expect(update.$set).toMatchObject({ removedAt: null, source: AttendanceSource.MANUAL });
  });

  it('404s an unknown session and rejects an inverted time range', async () => {
    const missing = setup();
    missing.sessionModel.findOne.mockReturnValue(mockQuery(null));
    await expect(missing.service.add(admin, payload, NOW)).rejects.toThrow(new NotFoundException(AcademicsErrors.SESSION_NOT_FOUND));
    const { service } = setup();
    await expect(service.add(admin, { ...payload, joinedAt: payload.leftAt, leftAt: payload.joinedAt }, NOW)).rejects.toThrow(ConflictException);
  });
});
