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

const PROGRAM = '64b000000000000000000001';
const LEVEL = '64b000000000000000000002';

function setup() {
  const session = { withTransaction: jest.fn((callback: () => Promise<unknown>) => callback()), endSession: jest.fn() };
  const connection = { startSession: jest.fn().mockResolvedValue(session) };
  const programs = {
    findOrCreateByName: jest.fn().mockResolvedValue({ _id: PROGRAM }),
    findOne: jest.fn().mockResolvedValue({ _id: PROGRAM }),
  };
  const levels = {
    findOrCreateByName: jest.fn().mockResolvedValue({ _id: LEVEL }),
    findOne: jest.fn().mockResolvedValue({ _id: LEVEL }),
  };
  const courses = { findOrCreateByName: jest.fn().mockResolvedValue({ _id: 'course' }) };
  const groups = { createDocument: jest.fn().mockResolvedValue({ _id: 'group' }) };
  const service = new QuickGroupService(connection as never, programs as never, levels as never, courses as never, groups as never);
  return { service, connection, session, programs, levels, courses, groups };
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

  it('creates what is named, then the group on its program and level, counting sessions through the end date', async () => {
    const { service, session, programs, levels, courses, groups } = setup();
    await expect(service.create(actor, fields)).resolves.toEqual({ groupId: 'group' });
    expect(programs.findOrCreateByName).toHaveBeenCalledWith(actor, 'Arabic', session);
    expect(levels.findOrCreateByName).toHaveBeenCalledWith(actor, 'Beginner', session);
    const [, courseKey] = courses.findOrCreateByName.mock.calls[0];
    expect(courseKey.name).toBe('Reading');
    expect(String(courseKey.programId)).toBe(PROGRAM);
    expect(String(courseKey.levelId)).toBe(LEVEL);
    expect(groups.createDocument).toHaveBeenCalledWith(
      actor,
      expect.objectContaining({ programId: PROGRAM, levelId: LEVEL, name: fields.name, minStudents: 1, maxStudents: 1000, totalSessions: 3 }),
      session
    );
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
    const { service, session, programs, levels, courses, groups } = setup();
    const { programName: _program, courseName: _course, levelName: _level, ...group } = fields;
    const dto = plainToInstance(QuickGroupDto, { ...group, programId: PROGRAM, levelId: LEVEL });
    expect(validateSync(dto)).toEqual([]);
    await service.create(actor, dto);
    expect(programs.findOne).toHaveBeenCalledWith(actor, PROGRAM, session);
    expect(levels.findOne).toHaveBeenCalledWith(actor, LEVEL, session);
    expect(programs.findOrCreateByName).not.toHaveBeenCalled();
    expect(levels.findOrCreateByName).not.toHaveBeenCalled();
    expect(courses.findOrCreateByName).not.toHaveBeenCalled();
    expect(groups.createDocument).toHaveBeenCalledWith(actor, expect.objectContaining({ programId: PROGRAM, levelId: LEVEL }), session);
  });

  it('propagates creation failures out of the transaction and closes the session', async () => {
    const { service, session, groups } = setup();
    const failure = new Error('Group write failed');
    groups.createDocument.mockRejectedValue(failure);
    await expect(service.create(actor, fields)).rejects.toBe(failure);
    expect(session.endSession).toHaveBeenCalledTimes(1);
  });
});
