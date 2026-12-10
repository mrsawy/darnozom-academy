import { MeetingProvider } from '@darnozom/shared-types';
import { headers } from 'next/headers';
import { expect, it, vi } from 'vitest';
import { createAuthorizedNatsRequest } from '@/lib/utils/createNatsRequest';
import { quickCreateGroup } from './groups.action';

vi.mock('next/headers', () => ({ headers: vi.fn() }));
vi.mock('@/lib/utils/createNatsRequest', () => ({
  createAuthorizedNatsRequest: vi.fn().mockResolvedValue({ groupId: 'new-group' }),
}));

const group = {
  programName: 'Program',
  courseName: 'Course',
  levelName: 'Level',
  name: 'Group',
  timezone: 'Africa/Cairo',
  startDate: '2026-12-15',
  estimatedEndDate: '2026-12-22',
  schedule: [{ dayOfWeek: 2, startTime: '10:00', durationMinutes: 60 }],
  meetingProvider: MeetingProvider.AGORA,
  meetingLink: null,
  whatsappGroupLink: null,
};

it.each([
  [{ 'x-vercel-ip-timezone': 'Asia/Riyadh' }, 'Asia/Riyadh'],
  [{ 'cf-timezone': 'Europe/London' }, 'Europe/London'],
  [{ 'cf-timezone': 'invalid' }, group.timezone],
  [{}, group.timezone],
] as const)(
  'resolves the timezone from IP-derived headers or the browser',
  async (entries, timezone) => {
    vi.mocked(headers).mockResolvedValue(new Headers(entries));
    await quickCreateGroup(group);
    expect(createAuthorizedNatsRequest).toHaveBeenLastCalledWith('academics.groups.quickCreate', {
      ...group,
      timezone,
    });
  }
);
