import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AcademicsErrors, MeetingProvider, Roles } from '@darnozom/shared-types';
import { QuickGroupDto } from './dto/quick-group.dto';
import { QuickGroupService } from './quick-group.service';

const actor = { _id: 'actor', roleName: Roles.MANAGER, organizationId: 'org', additionalRoles: [] };
const fields = {
  programName: 'Arabic',
  courseName: 'Reading',
  levelName: 'Beginner',
  startDate: '2026-12-15',
  estimatedEndDate: '2026-12-29',
  name: 'Morning group',
  timezone: 'Africa/Cairo',
  schedule: [{ dayOfWeek: 2, startTime: '10:00', durationMinutes: 60 }],
  meetingProvider: MeetingProvider.AGORA,
};

function setup() {
  const session = { withTransaction: jest.fn((callback: () => Promise<unknown>) => callback()), endSession: jest.fn() };
  const connection = { startSession: jest.fn().mockResolvedValue(session) };
  const programs = {
    create: jest.fn().mockResolvedValue({ _id: 'program' }),
    createCourse: jest.fn().mockResolvedValue({ _id: 'course' }),
    findOne: jest.fn().mockResolvedValue({ _id: 'program' }),
    assertCourseInProgram: jest.fn().mockResolvedValue(undefined as never),
  };
  const levels = {
    create: jest.fn().mockResolvedValue({ _id: 'level' }),
    findOne: jest.fn().mockResolvedValue({ _id: 'existing-level', courseId: 'existing-course' }),
  };
  const groups = { createDocument: jest.fn().mockResolvedValue({ _id: 'group' }) };
  const service = new QuickGroupService(connection as never, programs as never, levels as never, groups as never);
  return { service, connection, session, programs, levels, groups };
}

describe('quick group creation', () => {
  it('validates the hierarchy names, dates and nested group schedule', () => {
    expect(validateSync(plainToInstance(QuickGroupDto, fields))).toEqual([]);
    const invalid = plainToInstance(QuickGroupDto, {
      ...fields,
      programName: '  ',
      startDate: '2026-02-31',
      schedule: [{ dayOfWeek: 7, startTime: '10:00', durationMinutes: 60 }],
    });
    expect(validateSync(invalid).map((error) => error.property)).toEqual(expect.arrayContaining(['programName', 'startDate', 'schedule']));
  });

  it('attaches the group directly to its level and counts sessions through the inclusive end date', async () => {
    const { service, session, programs, levels, groups } = setup();
    await expect(service.create(actor, fields)).resolves.toEqual({ groupId: 'group' });
    expect(programs.create).toHaveBeenCalledWith(actor, { name: 'Arabic' }, session);
    expect(programs.createCourse).toHaveBeenCalledWith(actor, 'Reading', { programId: 'program', session });
    expect(levels.create).toHaveBeenCalledWith(actor, { courseId: 'course', name: 'Beginner', order: 1 }, session);
    expect(groups.createDocument).toHaveBeenCalledWith(
      actor,
      expect.objectContaining({ levelId: 'level', name: fields.name, minStudents: 1, maxStudents: 1000, totalSessions: 3 }),
      session
    );
    expect(groups.createDocument.mock.calls[0][1]).not.toHaveProperty('cohortId');
    expect(session.withTransaction).toHaveBeenCalledTimes(1);
    expect(session.endSession).toHaveBeenCalledTimes(1);
  });

  it('rejects a date range with no matching sessions before making writes', async () => {
    const { service, connection } = setup();
    await expect(service.create(actor, { ...fields, startDate: '2026-12-16', estimatedEndDate: '2026-12-17' })).rejects.toThrow(
      AcademicsErrors.INVALID_GROUP_SESSION_RANGE
    );
    expect(connection.startSession).not.toHaveBeenCalled();
  });

  it('accepts selected IDs without names and creates only the group', async () => {
    const { service, session, programs, levels, groups } = setup();
    const { programName: _program, courseName: _course, levelName: _level, ...group } = fields;
    const dto = plainToInstance(QuickGroupDto, {
      ...group,
      programId: '64b000000000000000000001',
      levelId: '64b000000000000000000002',
    });
    expect(validateSync(dto)).toEqual([]);
    await service.create(actor, dto);
    expect(programs.findOne).toHaveBeenCalledWith(actor, dto.programId, session);
    expect(programs.assertCourseInProgram).toHaveBeenCalledWith(actor, 'program', 'existing-course', session);
    expect(programs.create).not.toHaveBeenCalled();
    expect(programs.createCourse).not.toHaveBeenCalled();
    expect(levels.create).not.toHaveBeenCalled();
    expect(groups.createDocument).toHaveBeenCalledWith(actor, expect.objectContaining({ levelId: dto.levelId }), session);
  });

  it('creates a new course and level under a selected program', async () => {
    const { service, session, programs, levels } = setup();
    await service.create(actor, { ...fields, programId: 'existing-program' });
    expect(programs.create).not.toHaveBeenCalled();
    expect(programs.createCourse).toHaveBeenCalledWith(actor, fields.courseName, { programId: 'program', session });
    expect(levels.create).toHaveBeenCalled();
  });

  it('refuses a level outside the selected program before creating the group', async () => {
    const { service, programs, groups } = setup();
    programs.assertCourseInProgram.mockRejectedValue(new Error(AcademicsErrors.LEVEL_NOT_IN_PROGRAM));
    await expect(service.create(actor, { ...fields, programId: 'program', levelId: 'unrelated' })).rejects.toThrow(
      AcademicsErrors.LEVEL_NOT_IN_PROGRAM
    );
    expect(groups.createDocument).not.toHaveBeenCalled();
  });

  it('propagates creation failures out of the transaction and closes the session', async () => {
    const { service, session, groups } = setup();
    const failure = new Error('Group write failed');
    groups.createDocument.mockRejectedValue(failure);
    await expect(service.create(actor, fields)).rejects.toBe(failure);
    expect(session.endSession).toHaveBeenCalledTimes(1);
  });
});
