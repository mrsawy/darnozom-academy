import 'reflect-metadata';
import { PATTERN_METADATA } from '@nestjs/microservices/constants';
import { Actions, Subjects } from '@darnozom/shared-types';
import { PERMISSIONS_KEY } from 'src/role/permission.decorator';
import { SessionControllerMessage } from './session.controller.message';

const proto = SessionControllerMessage.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;

const expected: [string, string, Actions, Subjects][] = [
  ['start', 'academics.groups.start', Actions.UPDATE, Subjects.GROUP],
  ['create', 'academics.sessions.create', Actions.UPDATE, Subjects.GROUP],
  ['setCourse', 'academics.sessions.setCourse', Actions.UPDATE, Subjects.SESSION],
  ['reschedule', 'academics.sessions.reschedule', Actions.UPDATE, Subjects.GROUP],
  ['delete', 'academics.sessions.delete', Actions.UPDATE, Subjects.GROUP],
  ['findAll', 'academics.sessions.findAll', Actions.READ, Subjects.SESSION],
  ['findOne', 'academics.sessions.findOne', Actions.READ, Subjects.SESSION],
  ['cancel', 'academics.sessions.cancel', Actions.UPDATE, Subjects.GROUP],
  ['markAttendance', 'academics.sessions.markAttendance', Actions.READ, Subjects.SESSION],
  ['markTeacherAttendance', 'academics.sessions.markTeacherAttendance', Actions.READ, Subjects.SESSION],
  ['attendanceReport', 'academics.attendance.report', Actions.READ, Subjects.SESSION],
  ['listSupervisorVisits', 'academics.supervisorVisits.list', Actions.READ, Subjects.SESSION],
  ['addSupervisorVisit', 'academics.supervisorVisits.add', Actions.READ, Subjects.SESSION],
  ['editSupervisorVisit', 'academics.supervisorVisits.edit', Actions.READ, Subjects.SESSION],
  ['removeSupervisorVisit', 'academics.supervisorVisits.remove', Actions.READ, Subjects.SESSION],
  ['submitReport', 'academics.sessions.submitReport', Actions.UPDATE, Subjects.SESSION],
  ['editReport', 'academics.sessions.editReport', Actions.UPDATE, Subjects.SESSION],
  ['saveSupervisorReport', 'academics.sessions.saveSupervisorReport', Actions.READ, Subjects.SESSION],
  ['join', 'academics.sessions.join', Actions.READ, Subjects.SESSION],
  ['heartbeat', 'academics.sessions.heartbeat', Actions.READ, Subjects.SESSION],
  ['leave', 'academics.sessions.leave', Actions.READ, Subjects.SESSION],
  ['listFollowUps', 'academics.followUps.list', Actions.UPDATE, Subjects.GROUP],
  ['updateFollowUp', 'academics.followUps.update', Actions.UPDATE, Subjects.GROUP],
];

describe('SessionControllerMessage', () => {
  it.each(expected)('%s answers %s and requires %s %s (never MANAGE)', (method, pattern, action, subject) => {
    expect(Reflect.getMetadata(PATTERN_METADATA, proto[method])).toEqual([pattern]);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, proto[method])).toEqual([{ action, subject }]);
    expect(action).not.toBe(Actions.MANAGE);
  });

  it('exposes exactly the documented handlers', () => {
    const handlers = Object.getOwnPropertyNames(SessionControllerMessage.prototype).filter((name) => name !== 'constructor');
    expect(handlers.toSorted()).toEqual(expected.map(([method]) => method).toSorted());
  });
});
