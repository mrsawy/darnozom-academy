'use client';

import { ATTENDANCE_OPEN_MINUTES_BEFORE, SessionStatus } from '@darnozom/shared-types';
import { useLocale, useTranslations } from 'next-intl';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/atoms/dialog';
import { SessionJoinButton } from '@/components/organs/academics/session-join-button';
import { SessionStatusBadge } from '@/components/organs/academics/session-status-badge';
import { ROUTE_STUDENT_SESSION_CALL } from '@/lib/data/constants/routes.constants';
import { useNow } from '@/lib/hooks/use-now';
import type { ISession } from '@/lib/types/academics/academics';
import { isJoinable } from '@/lib/utils/academics/join-window';
import { formatSessionTime } from '@/lib/utils/academics/session-time';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{label}</p>
      <div className="font-medium">{children}</div>
    </div>
  );
}

/** A group session on the student calendar: details, and Join while the join window is open. */
export function SessionEventModal({
  session,
  open,
  onOpenChange,
}: {
  session: ISession | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('StudentCalendar');
  const locale = useLocale();
  const now = useNow();

  const joinable = !!session && isJoinable(session, now);
  const upcoming =
    !!session &&
    !joinable &&
    session.status === SessionStatus.SCHEDULED &&
    new Date(session.startsAt).getTime() > now.getTime();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-md"
        dir={locale === 'ar' ? 'rtl' : 'ltr'}>
        {session ? (
          <>
            <DialogHeader>
              <DialogTitle>{t('eventDetails')}</DialogTitle>
              <DialogDescription className="sr-only">{session.groupName}</DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-sm">
              <Row label={t('type')}>{t('types.SESSION')}</Row>
              <Row label={t('group')}>{`${session.groupName ?? '—'} · #${session.sequence}`}</Row>
              <Row label={t('status')}>
                <SessionStatusBadge status={session.status} />
              </Row>
              <Row label={t('starts')}>{formatSessionTime(session.startsAt, locale)}</Row>
              <Row label={t('ends')}>{formatSessionTime(session.endsAt, locale)}</Row>
            </div>
            {joinable ? (
              <div className="flex justify-end pt-2">
                <SessionJoinButton
                  sessionId={session._id}
                  provider={session.meetingProvider}
                  callHref={ROUTE_STUDENT_SESSION_CALL(session._id)}
                  size="default"
                />
              </div>
            ) : upcoming ? (
              <p className="text-muted-foreground pt-2 text-xs">
                {t('joinOpensHint', { minutes: ATTENDANCE_OPEN_MINUTES_BEFORE })}
              </p>
            ) : null}
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
