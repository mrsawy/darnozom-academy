import 'reflect-metadata';
import { Country, GroupStatus, Roles, UserStatus } from '@darnozom/shared-types';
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

/** The weekly slot the fixture's sessions come to; an existing group matches by program, level, start date and this. */
const WEEKLY_SLOT = [{ dayOfWeek: 0, startTime: '10:00', durationMinutes: 60 }];
const PROGRAM = '64b0000000000000000000a1';
const LEVEL = '64b0000000000000000000a2';
const COURSE = '64b0000000000000000000a3';
/** createDocument double that echoes the total it was given, like the real group. */
const createdGroup = (id: string) => async (_actor: unknown, dto: { totalSessions?: number | null }) => ({
  _id: id,
  totalSessions: dto.totalSessions ?? null,
});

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
  const groupModel = { find: jest.fn(() => query([])), updateOne: jest.fn(() => query({ matchedCount: 1 })) };
  const availability = { updateOne: jest.fn(() => query({ matchedCount: 1 })) };
  const programs = { findOrCreateByName: jest.fn().mockResolvedValue({ _id: PROGRAM }) };
  const levels = { findOrCreateByName: jest.fn().mockResolvedValue({ _id: LEVEL }) };
  const courses = { findOrCreateByName: jest.fn(async (_actor, key: { name: string }) => ({ _id: COURSE, name: key.name, order: 1 })) };
  const subjects = { findOrCreateByName: jest.fn().mockResolvedValue({ _id: '64b0000000000000000000a4' }) };
  const groups = { createDocument: jest.fn(createdGroup('new-group')) as jest.Mock };
  const accounts = { assertCapacity: jest.fn(), create: jest.fn(async (_org, data) => ({ ...data, _id: data.email })) };
  const users = { notifyCreated: jest.fn() };
  const service = new GroupImportService(
    connection as never,
    userModel as never,
    groupModel as never,
    programs as never,
    levels as never,
    courses as never,
    subjects as never,
    groups as never,
    accounts as never,
    users as never,
    availability as never
  );
  return { service, session, userModel, groups, accounts, users, groupModel, availability, programs, levels, courses, subjects };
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
      programId: PROGRAM,
      levelId: LEVEL,
      courses: [{ courseId: COURSE }],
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
  userModel.find
    .mockImplementationOnce(() => query([]))
    .mockImplementationOnce(() =>
      query([
        { _id: 'new1@example.com', email: 'new1@example.com', roleName: Roles.STUDENT, status: UserStatus.ACTIVE },
        { _id: father.email, email: father.email, roleName: Roles.PARENT, status: UserStatus.ACTIVE },
      ])
    );
  const dto = plainToInstance(GroupWorkbookImportDto, {
    acknowledgeAccounts,
    contentSent: true,
    groups: [
      { ...first, students: [fields.students[1]] },
      { ...first, students: [fields.students[1], fields.students[2]] },
    ],
  });
  expect(validateSync(dto, { whitelist: true, forbidNonWhitelisted: true })).toEqual([]);
  groups.createDocument.mockImplementationOnce(createdGroup('first')).mockImplementationOnce(createdGroup('second'));

  const report = jest.fn().mockResolvedValue(undefined as never);
  await expect(service.createWorkbook(actor, dto, report)).resolves.toEqual({
    groupIds: ['first', 'second'],
    sessions: 4,
    students: 3,
    createdStudents: 2,
    createdFathers: 1,
    createdInstructors: 0,
    updatedGroups: 0,
  });
  expect(session.withTransaction).toHaveBeenCalledTimes(1);
  expect(report.mock.calls.map(([progress]) => progress)).toEqual([
    { phase: 'validating', outcomes: [] },
    { phase: 'processing', currentIndex: 0, outcomes: [] },
    { phase: 'processing', currentIndex: 1, outcomes: [{ index: 0, state: 'created' }] },
    {
      phase: 'saving',
      outcomes: [
        { index: 0, state: 'created' },
        { index: 1, state: 'created' },
      ],
    },
  ]);
  expect(accounts.assertCapacity.mock.calls).toEqual([
    [actor.organizationId, 2, 1],
    [actor.organizationId, 3, 1],
  ]);
  expect(groups.createDocument.mock.calls[1][3].studentIds).toEqual(['new1@example.com', 'new2@example.com']);
  expect(groups.createDocument.mock.calls.map((call) => call[3].contentSent)).toEqual([true, true]);
  expect(users.notifyCreated).toHaveBeenCalledTimes(3);
});

it('creates an active instructor once for multiple groups sharing their email', async () => {
  const { service, userModel, accounts, users, groups } = setup();
  const { acknowledgeAccounts, ...group } = fields;
  const instructor = { email: 'teacher@example.com', firstName: 'Test', lastName: 'Teacher', phone: '12025550123' };
  userModel.find
    .mockImplementationOnce(() => query([]))
    .mockImplementationOnce(() => query([{ ...instructor, _id: 'teacher', roleName: Roles.INSTRUCTOR, status: UserStatus.ACTIVE }]));
  const dto = plainToInstance(GroupWorkbookImportDto, {
    acknowledgeAccounts,
    groups: [
      { ...group, students: [], instructor },
      { ...group, students: [], instructor: { email: 'TEACHER@example.com' } },
    ],
  });
  expect(validateSync(dto, { whitelist: true, forbidNonWhitelisted: true })).toEqual([]);
  await expect(service.createWorkbook(actor, dto)).resolves.toMatchObject({ createdInstructors: 1 });
  expect(accounts.assertCapacity).toHaveBeenCalledWith(actor.organizationId, 1, 0);
  expect(accounts.create).toHaveBeenCalledTimes(1);
  expect(accounts.create.mock.calls[0][1]).toMatchObject({ ...instructor, roleName: Roles.INSTRUCTOR, status: UserStatus.ACTIVE });
  expect(groups.createDocument.mock.calls.map((call) => call[3].teacherId)).toEqual(['teacher@example.com', 'teacher']);
  expect(users.notifyCreated).toHaveBeenCalledTimes(1);
});

it('backfills an existing group and creates a full-week availability record without recreating the group or its roster', async () => {
  const { service, groupModel, groups, availability, accounts, userModel, session } = setup();
  const { acknowledgeAccounts, ...group } = fields;
  const existingGroup = { _id: 'old-group', teacherId: null, status: GroupStatus.FORMING, timezone: 'Africa/Cairo', schedule: WEEKLY_SLOT };
  groupModel.find.mockImplementation(() => query([existingGroup]));
  userModel.find.mockImplementationOnce(() => query([]));
  const instructor = { email: 'teacher@example.com', firstName: 'Test', lastName: 'Teacher', phone: '12025550123' };
  const dto = plainToInstance(GroupWorkbookImportDto, { acknowledgeAccounts, contentSent: true, groups: [{ ...group, instructor }] });
  await expect(service.createWorkbook(actor, dto)).resolves.toMatchObject({
    groupIds: ['old-group'],
    updatedGroups: 1,
    createdInstructors: 1,
    createdStudents: 0,
    createdFathers: 0,
  });
  expect(groups.createDocument).not.toHaveBeenCalled();
  expect(accounts.create).toHaveBeenCalledTimes(1);
  expect(groupModel.updateOne).toHaveBeenCalledWith(
    expect.objectContaining({ _id: 'old-group', teacherId: null }),
    { $set: { teacherId: instructor.email, contentSent: { done: true, by: expect.anything(), at: expect.any(Date) } } },
    { session }
  );
  expect(availability.updateOne).toHaveBeenCalledWith(
    expect.objectContaining({ teacherId: instructor.email }),
    {
      $setOnInsert: expect.objectContaining({
        timezone: 'Africa/Cairo',
        slots: Array.from({ length: 7 }, (_, dayOfWeek) => ({ dayOfWeek, startTime: '00:00', endTime: '24:00' })),
      }),
    },
    { upsert: true, session }
  );

  groupModel.find.mockImplementation(() => query([{ ...existingGroup, teacherId: instructor.email, contentSent: { done: true } }]));
  userModel.find.mockImplementationOnce(() =>
    query([{ ...instructor, _id: instructor.email, roleName: Roles.INSTRUCTOR, status: UserStatus.ACTIVE }])
  );
  await expect(service.createWorkbook(actor, dto)).resolves.toMatchObject({ updatedGroups: 0, createdInstructors: 0 });
  expect(accounts.create).toHaveBeenCalledTimes(1);
  expect(groupModel.updateOne).toHaveBeenCalledTimes(1);
});

it('marks content as sent when a matching group has no instructor in the reuploaded workbook', async () => {
  const { service, groupModel, groups, accounts } = setup();
  const { acknowledgeAccounts, ...group } = fields;
  groupModel.find.mockImplementation(() => query([{ _id: 'old-group', teacherId: 'assigned', status: GroupStatus.RUNNING, schedule: WEEKLY_SLOT }]));
  const dto = plainToInstance(GroupWorkbookImportDto, { acknowledgeAccounts, contentSent: true, groups: [group] });
  await expect(service.createWorkbook(actor, dto)).resolves.toMatchObject({ groupIds: ['old-group'], updatedGroups: 1 });
  expect(groupModel.updateOne).toHaveBeenCalledWith(
    expect.objectContaining({ _id: 'old-group', 'contentSent.done': { $ne: true } }),
    { $set: { contentSent: { done: true, by: expect.anything(), at: expect.any(Date) } } },
    expect.objectContaining({ session: expect.anything() })
  );
  expect(groups.createDocument).not.toHaveBeenCalled();
  expect(accounts.create).not.toHaveBeenCalled();
});

it('marks content without changing a matching group’s existing instructor', async () => {
  const { service, groupModel, groups, accounts, userModel } = setup();
  const { acknowledgeAccounts, ...group } = fields;
  groupModel.find.mockImplementation(() => query([{ _id: 'old-group', teacherId: 'assigned', status: GroupStatus.FORMING, schedule: WEEKLY_SLOT }]));
  const dto = plainToInstance(GroupWorkbookImportDto, {
    acknowledgeAccounts,
    contentSent: true,
    groups: [{ ...group, instructor: { email: 'other@example.com' } }],
  });
  await expect(service.createWorkbook(actor, dto)).resolves.toMatchObject({ updatedGroups: 1 });
  expect(groupModel.updateOne).toHaveBeenCalledWith(
    expect.objectContaining({ _id: 'old-group' }),
    { $set: { contentSent: { done: true, by: expect.anything(), at: expect.any(Date) } } },
    expect.objectContaining({ session: expect.anything() })
  );
  expect(userModel.find).not.toHaveBeenCalled();
  expect(groups.createDocument).not.toHaveBeenCalled();
  expect(accounts.create).not.toHaveBeenCalled();
});

it('keeps a different instructor already assigned to a matching group', async () => {
  const { service, groupModel, userModel, accounts, availability } = setup();
  const { acknowledgeAccounts, ...group } = fields;
  groupModel.find.mockImplementation(() => query([{ _id: 'old-group', teacherId: 'assigned', status: GroupStatus.FORMING, schedule: WEEKLY_SLOT }]));
  userModel.find.mockImplementation(() => query([]));
  const instructor = { email: 'teacher@example.com', firstName: 'Test', lastName: 'Teacher', phone: '12025550123' };
  const dto = plainToInstance(GroupWorkbookImportDto, { acknowledgeAccounts, groups: [{ ...group, instructor }] });
  await expect(service.createWorkbook(actor, dto)).rejects.toThrow('groupImportInstructorAssigned');
  expect(accounts.create).not.toHaveBeenCalled();
  expect(groupModel.updateOne).not.toHaveBeenCalled();
  expect(availability.updateOne).not.toHaveBeenCalled();
});

it('does not publish account events when a later group fails inside the workbook transaction', async () => {
  const { service, session, groups, users } = setup();
  const { acknowledgeAccounts, ...group } = fields;
  groups.createDocument.mockImplementationOnce(createdGroup('first')).mockRejectedValueOnce(new Error('group write failed'));
  const dto = plainToInstance(GroupWorkbookImportDto, {
    acknowledgeAccounts,
    groups: [group, { ...group, students: [] }],
  });
  const report = jest.fn().mockResolvedValue(undefined as never);
  await expect(service.createWorkbook(actor, dto, report)).rejects.toThrow('group write failed');
  expect(report).toHaveBeenLastCalledWith(
    expect.objectContaining({
      outcomes: [
        { index: 0, state: 'created' },
        { index: 1, state: 'failed', error: 'groupImportJobFailed' },
      ],
    })
  );
  expect(session.withTransaction).toHaveBeenCalledTimes(1);
  expect(session.endSession).toHaveBeenCalledTimes(1);
  expect(users.notifyCreated).not.toHaveBeenCalled();
});

it('reports all invalid groups found during validation before starting database writes', async () => {
  const { service, session, groups } = setup();
  const { acknowledgeAccounts, ...group } = fields;
  const dto = plainToInstance(GroupWorkbookImportDto, {
    acknowledgeAccounts,
    groups: [
      { ...group, sessions: [{ startsAt: '2026-12-27T12:00:00+02:00', endsAt: '2026-12-27T11:00:00+02:00' }] },
      { ...group, sessions: [{ startsAt: '2026-12-28T12:00:00+02:00', endsAt: '2026-12-28T11:00:00+02:00' }] },
    ],
  });
  const report = jest.fn().mockResolvedValue(undefined as never);
  await expect(service.createWorkbook(actor, dto, report)).rejects.toThrow('groupImportInvalidSessions');
  expect(report).toHaveBeenLastCalledWith({
    phase: 'validating',
    outcomes: [
      { index: 0, state: 'failed', error: 'groupImportInvalidSessions' },
      { index: 1, state: 'failed', error: 'groupImportInvalidSessions' },
    ],
  });
  expect(session.withTransaction).not.toHaveBeenCalled();
  expect(groups.createDocument).not.toHaveBeenCalled();
});

it('commits workbook groups independently and continues after an aborted MongoDB transaction', async () => {
  const { service, session, groups, groupModel } = setup();
  const { acknowledgeAccounts, ...group } = fields;
  const dto = plainToInstance(GroupWorkbookImportDto, {
    acknowledgeAccounts,
    groups: ['Already saved', 'Aborted', 'Later group'].map((name) => ({ ...group, name, students: [] })),
  });
  groupModel.find.mockImplementationOnce(() => query([{ _id: 'existing-group', schedule: WEEKLY_SLOT }]));
  const aborted = Object.assign(new Error('Transaction with { txnNumber: 2 } has been aborted.'), { name: 'MongoServerError', code: 251 });
  groups.createDocument.mockRejectedValueOnce(aborted).mockImplementationOnce(createdGroup('later-group'));
  const report = jest.fn().mockResolvedValue(undefined as never);
  await expect(service.createQueuedWorkbook(actor, dto, report)).resolves.toMatchObject({
    groupIds: ['existing-group', 'later-group'],
  });
  expect(session.withTransaction).toHaveBeenCalledTimes(3);
  expect(report).toHaveBeenLastCalledWith(
    expect.objectContaining({
      committedByGroup: true,
      outcomes: [
        { index: 0, state: 'unchanged' },
        { index: 1, state: 'failed', error: 'groupImportTransactionAborted' },
        { index: 2, state: 'created' },
      ],
    })
  );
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

it('gives the group every named course, in the courses own order, creating missing ones with the subject', async () => {
  const { service, session, groups, courses, subjects } = setup();
  const first = '64b0000000000000000000b1';
  const second = '64b0000000000000000000b2';
  courses.findOrCreateByName.mockImplementation(async (_actor, key: { name: string }) =>
    key.name === 'Tajweed' ? { _id: second, name: 'Tajweed', order: 2 } : { _id: first, name: 'Juz Amma', order: 1 }
  );
  const dto = plainToInstance(GroupImportDto, { ...fields, courseName: ' Tajweed | Juz Amma |', subjectName: 'Quran', students: [] });
  expect(validateSync(dto)).toEqual([]);

  await service.create(actor, dto);

  expect(subjects.findOrCreateByName).toHaveBeenCalledWith(actor, 'Quran', session);
  expect(courses.findOrCreateByName.mock.calls.map(([, key]) => key.name)).toEqual(['Tajweed', 'Juz Amma']);
  expect(groups.createDocument.mock.calls[0][1].courses).toEqual([{ courseId: first }, { courseId: second }]);
});

it('lets the group pick up every course of its program and level when no course is named', async () => {
  const { service, groups, courses } = setup();
  await service.create(actor, plainToInstance(GroupImportDto, { ...fields, courseName: undefined, students: [] }));
  expect(courses.findOrCreateByName).not.toHaveBeenCalled();
  expect(groups.createDocument.mock.calls[0][1]).not.toHaveProperty('courses');
});
