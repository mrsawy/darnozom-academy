import { MyWorkKind, type MyWorkItem } from '@darnozom/shared-types';
import {
  ROUTE_ORG_ACADEMICS_GROUP,
  ROUTE_ORG_MY_EVALUATIONS,
  ROUTE_ORG_SESSION,
  ROUTE_ORG_SESSION_CALL,
  ROUTE_STUDENT_MY_GROUP,
  ROUTE_STUDENT_MY_SESSIONS,
  ROUTE_STUDENT_SESSION_CALL,
} from '@/lib/data/constants/routes.constants';

/** Which dashboard the board is rendered in: staff links go to the org dashboard, student links to the student one. */
export type MyWorkAudience = 'org' | 'student';

/** Kinds whose main action is joining the session's meeting when the join window is open. */
export const JOIN_KINDS: ReadonlySet<MyWorkKind> = new Set([
  MyWorkKind.INSTRUCTOR_JOIN_SESSION,
  MyWorkKind.SUPERVISOR_OBSERVE_SESSION,
  MyWorkKind.STUDENT_JOIN_SESSION,
]);

/** The page that shows an item in full: clicking the item opens it. */
export function itemHref(item: MyWorkItem, audience: MyWorkAudience): string {
  if (audience === 'student') {
    return item.groupId ? ROUTE_STUDENT_MY_GROUP(item.groupId) : ROUTE_STUDENT_MY_SESSIONS;
  }
  if (item.kind === MyWorkKind.INSTRUCTOR_NEW_EVALUATION) return ROUTE_ORG_MY_EVALUATIONS;
  if (item.sessionId) return ROUTE_ORG_SESSION(item.sessionId);
  if (item.groupId) return ROUTE_ORG_ACADEMICS_GROUP(item.groupId);
  return ROUTE_ORG_MY_EVALUATIONS;
}

/** The in-platform call page for a session, used by the join button for in-app meetings. */
export function callHref(sessionId: string, audience: MyWorkAudience): string {
  return audience === 'student'
    ? ROUTE_STUDENT_SESSION_CALL(sessionId)
    : ROUTE_ORG_SESSION_CALL(sessionId);
}

/** Translation key (under MyWork.actions) of the button that opens the item's page. */
export function actionKey(kind: MyWorkKind): string {
  switch (kind) {
    case MyWorkKind.INSTRUCTOR_TAKE_ATTENDANCE: {
      return 'takeAttendance';
    }
    case MyWorkKind.INSTRUCTOR_SUBMIT_REPORT: {
      return 'writeReport';
    }
    case MyWorkKind.INSTRUCTOR_NEW_EVALUATION: {
      return 'viewEvaluation';
    }
    case MyWorkKind.SUPERVISOR_EVALUATE_SESSION: {
      return 'evaluate';
    }
    case MyWorkKind.SUPERVISOR_RECORD_INSTRUCTOR_ATTENDANCE: {
      return 'recordAttendance';
    }
    case MyWorkKind.SUPERVISOR_COMPLETE_STUDENT_ATTENDANCE: {
      return 'completeAttendance';
    }
    case MyWorkKind.SUPERVISOR_PRE_START_TASK: {
      return 'openGroup';
    }
    case MyWorkKind.STUDENT_JOIN_SESSION:
    case MyWorkKind.STUDENT_UPCOMING_SESSION:
    case MyWorkKind.STUDENT_MISSED_SESSION:
    case MyWorkKind.STUDENT_NEW_FEEDBACK: {
      return 'viewGroup';
    }
    default: {
      return 'openSession';
    }
  }
}
