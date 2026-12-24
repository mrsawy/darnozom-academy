import { describe, expect, it } from 'vitest';
import {
  MyWorkKind,
  MyWorkRole,
  MyWorkUrgency,
  type MyWorkItem,
  type MyWorkView,
} from '@darnozom/shared-types';
import { moveItems } from './use-my-work.hook';

const item = (id: string, urgency: MyWorkUrgency): MyWorkItem => ({
  id,
  kind: MyWorkKind.INSTRUCTOR_SUBMIT_REPORT,
  role: MyWorkRole.INSTRUCTOR,
  urgency,
  dueAt: null,
  groupId: 'g',
  groupName: 'G',
  sessionId: null,
  sessionSequence: null,
  startsAt: null,
  endsAt: null,
  teacherName: null,
  details: {},
});

const view = (items: MyWorkItem[], hiddenItems: MyWorkItem[] = []): MyWorkView => ({
  generatedAt: '',
  sections: [
    {
      role: MyWorkRole.INSTRUCTOR,
      items,
      hiddenItems,
      counts: { OVERDUE: 0, NOW: 0, TODAY: 0, PENDING: 0, UPCOMING: 0, INFO: 0 },
      attendance: {},
      groupCount: 1,
    },
  ],
});

describe('moveItems', () => {
  it('moves hidden tasks out of the list and recounts', () => {
    const [section] = moveItems(
      view([item('a', MyWorkUrgency.OVERDUE), item('b', MyWorkUrgency.NOW)]),
      new Set(['a']),
      true
    ).sections;
    expect(section.items.map((entry) => entry.id)).toEqual(['b']);
    expect(section.hiddenItems.map((entry) => entry.id)).toEqual(['a']);
    expect(section.counts).toMatchObject({ OVERDUE: 0, NOW: 1 });
  });

  it('puts restored tasks back in urgency order', () => {
    const [section] = moveItems(
      view([item('b', MyWorkUrgency.NOW)], [item('a', MyWorkUrgency.OVERDUE)]),
      new Set(['a']),
      false
    ).sections;
    expect(section.items.map((entry) => entry.id)).toEqual(['a', 'b']);
    expect(section.hiddenItems).toEqual([]);
    expect(section.counts).toMatchObject({ OVERDUE: 1, NOW: 1 });
  });
});
