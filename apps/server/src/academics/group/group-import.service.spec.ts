import 'reflect-metadata';
import { Country, Roles, UserStatus } from '@darnozom/shared-types';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { mockQuery } from '__test__/academics/mock-query';
import { GroupImportDto, GroupWorkbookImportDto } from './dto/group-import.dto';
import { GroupImportService } from './group-import.service';

const actor = { _id: '64b000000000000000000011', organizationId: '64b000000000000000000022', roleName: Roles.ADMIN, additionalRoles: [] };
const father = { email: 'father@example.com', firstName: 'Test', lastName: 'Parent', phone: '12025550100' };
const fields = {
  acknowledgeAccounts: true as const,
  programName: 'Quran',
  courseName: 'Reading',
  levelName: '1',
  name: 'Imported group',
  country: Country.Egypt,
  timezone: 'Africa/Cairo',
  sessions: [
    { startsAt: '2026-12-27T10:00:00+02:00', endsAt: '2026-12-27T11:00:00+02:00' },
    { startsAt: '2026-12-20T10:00:00+02:00', endsAt: '2026-12-20T11:00:00+02:00' },
  ],
  students: [
    { email: 'existing@example.com' },
    { email: 'new1@example.com', firstName: 'First', lastName: 'Child', phone: '12025550101', father },
    { email: 'new2@example.com', firstName: 'Second', lastName: 'Child', phone: '12025550102', father },
  ],
};

const query = (value: unknown) => {
  const chain = Object.assign(mockQuery(value), { session: () => chain, limit: () => chain, collation: () => chain });
  return chain;
};

function setup() {
  const session = { withTransaction: jest.fn((callback: () => Promise<unknown>) => callback()), endSession: jest.fn() };
  const connection = { startSession: jest.fn().mockResolvedValue(session) };
  const userModel = {
    find: jest.fn(() => query([{ _id: 'existing', email: 'EXISTING@example.com', roleName: Roles.STUDENT, status: UserStatus.ACTIVE }])),
    updateOne: jest.fn(() => query({})),
  };
  const programModel = { findOne: jest.fn(() => query({ _id: 'program' })) };
  const courseModel = { find: jest.fn(() => query([{ _id: 'course' }])) };
  const levelModel = { find: jest.fn(() => query([{ _id: 'level', name: '1', order: 1 }])) };
  const groupModel = { exists: jest.fn(() => query(null)) };
  const programs = { create: jest.fn(), createCourse: jest.fn() };
  const levels = { create: jest.fn() };
  const groups = { createDocument: jest.fn().mockResolvedValue({ _id: 'new-group' }) };
  const accounts = { assertCapacity: jest.fn(), create: jest.fn(async (_org, data) => ({ ...data, _id: data.email })) };
  const users = { notifyCreated: jest.fn() };
  const service = new GroupImportService(
    connection as never,
    userModel as never,
    programModel as never,
    courseModel as never,
    levelModel as never,
    groupModel as never,
    programs as never,
    levels as never,
    groups as never,
    accounts as never,
    users as never
  );
  return { service, session, userModel, groups, accounts, users };
}

it('validates a full payload with inferred timetable and requires account acknowledgement', () => {
  expect(validateSync(plainToInstance(GroupImportDto, fields))).toEqual([]);
  expect(validateSync(plainToInstance(GroupImportDto, { ...fields, acknowledgeAccounts: false }))).toHaveLength(1);
});

it('enrolls existing students, creates one shared father, and stages exact sessions in one transaction', async () => {
  const { service, session, groups, accounts, userModel, users } = setup();
  const result = await service.create(actor, plainToInstance(GroupImportDto, fields));
  expect(result).toEqual({ groupId: 'new-group', sessions: 2, students: 3, createdStudents: 2, createdFathers: 1 });
  expect(accounts.assertCapacity).toHaveBeenCalledWith(actor.organizationId, 3, 1);
  expect(accounts.create.mock.calls.map(([, account]) => account.roleName)).toEqual([Roles.PARENT, Roles.STUDENT, Roles.STUDENT]);
  expect(userModel.updateOne).toHaveBeenCalledTimes(2);
  expect(groups.createDocument).toHaveBeenCalledWith(
    actor,
    expect.objectContaining({
      levelId: 'level',
      totalSessions: 2,
      startDate: '2026-12-20',
      schedule: [{ dayOfWeek: 0, startTime: '10:00', durationMinutes: 60 }],
    }),
    session,
    {
      studentIds: ['existing', 'new1@example.com', 'new2@example.com'],
      sessions: [
        { startsAt: new Date('2026-12-20T08:00:00Z'), endsAt: new Date('2026-12-20T09:00:00Z') },
        { startsAt: new Date('2026-12-27T08:00:00Z'), endsAt: new Date('2026-12-27T09:00:00Z') },
      ],
    }
  );
  expect(users.notifyCreated).toHaveBeenCalledTimes(3);
  expect(session.endSession).toHaveBeenCalledTimes(1);
});

it('imports several groups together and counts each newly created account only once', async () => {
  const { service, session, groups, accounts, userModel, users } = setup();
  const { acknowledgeAccounts, ...first } = fields;
  userModel.find.mockImplementationOnce(() => query([])).mockImplementationOnce(() =>
    query([
      { _id: 'new1@example.com', email: 'new1@example.com', roleName: Roles.STUDENT, status: UserStatus.ACTIVE },
      { _id: father.email, email: father.email, roleName: Roles.PARENT, status: UserStatus.ACTIVE },
    ])
  );
  const dto = plainToInstance(GroupWorkbookImportDto, {
    acknowledgeAccounts,
    groups: [
      { ...first, students: [fields.students[1]] },
      { ...first, name: 'Second group', students: [fields.students[1], fields.students[2]] },
    ],
  });
  expect(validateSync(dto, { whitelist: true, forbidNonWhitelisted: true })).toEqual([]);
  groups.createDocument.mockResolvedValueOnce({ _id: 'first' }).mockResolvedValueOnce({ _id: 'second' });

  await expect(service.createWorkbook(actor, dto)).resolves.toEqual({
    groupIds: ['first', 'second'],
    sessions: 4,
    students: 3,
    createdStudents: 2,
    createdFathers: 1,
  });
  expect(session.withTransaction).toHaveBeenCalledTimes(1);
  expect(accounts.assertCapacity.mock.calls).toEqual([[actor.organizationId, 2, 1], [actor.organizationId, 3, 1]]);
  expect(groups.createDocument.mock.calls[1][3].studentIds).toEqual(['new1@example.com', 'new2@example.com']);
  expect(users.notifyCreated).toHaveBeenCalledTimes(3);
});

it('does not publish account events when a later group fails inside the workbook transaction', async () => {
  const { service, session, groups, users } = setup();
  const { acknowledgeAccounts, ...group } = fields;
  groups.createDocument.mockResolvedValueOnce({ _id: 'first' }).mockRejectedValueOnce(new Error('group write failed'));
  const dto = plainToInstance(GroupWorkbookImportDto, {
    acknowledgeAccounts,
    groups: [group, { ...group, name: 'Second group', students: [] }],
  });
  await expect(service.createWorkbook(actor, dto)).rejects.toThrow('group write failed');
  expect(session.withTransaction).toHaveBeenCalledTimes(1);
  expect(session.endSession).toHaveBeenCalledTimes(1);
  expect(users.notifyCreated).not.toHaveBeenCalled();
});

it('imports a weekly timetable without setting dates or booking sessions', async () => {
  const { service, session, groups } = setup();
  const { acknowledgeAccounts, ...group } = fields;
  const schedule = [{ dayOfWeek: 6, startTime: '09:30', durationMinutes: 60 }];
  const dto = plainToInstance(GroupWorkbookImportDto, {
    acknowledgeAccounts,
    groups: [{ ...group, schedule, sessions: [], students: [] }],
  });
  expect(validateSync(dto, { whitelist: true, forbidNonWhitelisted: true })).toEqual([]);

  await service.createWorkbook(actor, dto);
  expect(groups.createDocument).toHaveBeenCalledWith(
    actor,
    expect.objectContaining({ schedule, startDate: null, estimatedEndDate: null, totalSessions: null }),
    session,
    { sessions: undefined, studentIds: [] }
  );
});

it('counts recurring sessions inclusively from the reviewed timetable and dates', async () => {
  const { service, session, groups } = setup();
  const { acknowledgeAccounts, ...group } = fields;
  const startDate = '2026-12-12';
  const estimatedEndDate = '2026-12-19';
  const schedule = [
    { dayOfWeek: 6, startTime: '09:30', durationMinutes: 60 },
    { dayOfWeek: 2, startTime: '10:30', durationMinutes: 60 },
  ];
  const dto = plainToInstance(GroupWorkbookImportDto, {
    acknowledgeAccounts,
    groups: [{ ...group, schedule, sessions: [], students: [], startDate, estimatedEndDate }],
  });
  expect(validateSync(dto, { whitelist: true, forbidNonWhitelisted: true })).toEqual([]);
  await expect(service.createWorkbook(actor, dto)).resolves.toMatchObject({ sessions: 3 });
  expect(groups.createDocument).toHaveBeenCalledWith(
    actor,
    expect.objectContaining({ schedule, startDate, estimatedEndDate, totalSessions: 3 }),
    session,
    { sessions: undefined, studentIds: [] }
  );
  dto.groups[0].estimatedEndDate = '2026-12-11';
  await expect(service.createWorkbook(actor, dto)).rejects.toThrow();
  expect(groups.createDocument).toHaveBeenCalledTimes(1);
});
