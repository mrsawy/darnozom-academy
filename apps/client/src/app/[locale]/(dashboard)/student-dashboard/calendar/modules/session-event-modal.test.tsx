import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MeetingProvider, SessionStatus } from '@darnozom/shared-types';
import type { ISession } from '@/lib/types/academics/academics';
import { SessionEventModal } from './session-event-modal';

const NOW = new Date('2026-12-24T10:00:00Z');

vi.mock('next-intl', () => ({
  // eslint-disable-next-line unicorn/consistent-function-scoping -- hoisted vi.mock factory
  useTranslations: () => (key: string) => key,
  useLocale: () => 'en',
}));
vi.mock('@/lib/hooks/use-now', () => ({ useNow: () => NOW }));
vi.mock('@/components/organs/academics/session-join-button', () => ({
  SessionJoinButton: (props: { sessionId: string; provider?: string; callHref: string }) => (
    <button type="button" data-provider={props.provider} data-href={props.callHref}>
      {`join:${props.sessionId}`}
    </button>
  ),
}));

const session = (over: Partial<ISession> = {}): ISession => ({
  _id: 's1',
  groupId: 'g1',
  groupName: 'Group A',
  teacherId: 't1',
  sequence: 3,
  startsAt: '2026-12-24T10:15:00Z',
  endsAt: '2026-12-24T11:15:00Z',
  status: SessionStatus.SCHEDULED,
  attendance: [],
  meetingProvider: MeetingProvider.AGORA,
  ...over,
});

const renderModal = (s: ISession) =>
  render(<SessionEventModal session={s} open onOpenChange={vi.fn()} />);

describe('SessionEventModal', () => {
  it('offers Join inside the join window, routed to the student call page with the group provider', () => {
    renderModal(session());
    const button = screen.getByRole('button', { name: 'join:s1' });
    expect(button.dataset.provider).toBe(MeetingProvider.AGORA);
    expect(button.dataset.href).toBe('/student-dashboard/session-call/s1');
    expect(screen.queryByText('joinOpensHint')).not.toBeInTheDocument();
  });

  it('a later session shows when Join opens instead of a button', () => {
    renderModal(session({ startsAt: '2026-12-25T10:00:00Z', endsAt: '2026-12-25T11:00:00Z' }));
    expect(screen.queryByRole('button', { name: 'join:s1' })).not.toBeInTheDocument();
    expect(screen.getByText('joinOpensHint')).toBeInTheDocument();
  });

  it('a cancelled session offers neither Join nor the hint', () => {
    renderModal(session({ status: SessionStatus.CANCELLED }));
    expect(screen.queryByRole('button', { name: 'join:s1' })).not.toBeInTheDocument();
    expect(screen.queryByText('joinOpensHint')).not.toBeInTheDocument();
  });
});
