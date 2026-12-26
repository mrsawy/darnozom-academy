'use client';

import { useState } from 'react';
import { addDays, format } from 'date-fns';
import { Country } from '@darnozom/shared-types';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/atoms/button';
import { Input } from '@/components/atoms/input';
import { importGroupTitle, type GroupImportData } from '@/lib/utils/academics/group-import-file';

export function importDates() {
  const today = new Date();
  return {
    startDate: format(today, 'yyyy-MM-dd'),
    estimatedEndDate: format(addDays(today, 30), 'yyyy-MM-dd'),
  };
}

function dateValue(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return Number.NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
    ? time
    : Number.NaN;
}

function sessionCount(group: GroupImportData) {
  if (group.sessions.length > 0) return group.sessions.length;
  const start = dateValue(group.startDate);
  const end = dateValue(group.estimatedEndDate);
  const days = (end - start) / 86_400_000 + 1;
  if (!Number.isFinite(days) || days < 1) return 0;
  const slots = group.schedule ?? [];
  const first = new Date(start).getUTCDay();
  return (
    Math.floor(days / 7) * slots.length +
    slots.filter((slot) => (slot.dayOfWeek - first + 7) % 7 < days % 7).length
  );
}

function groupImportIssue(group: GroupImportData) {
  const count = sessionCount(group);
  if (count < 1 || count > 500) return 'dateError' as const;
  if (
    [group.programName, group.courseName, group.levelName].some(
      (name) => !name.trim() || name.length > 120
    )
  )
    return 'nameError' as const;
  try {
    new Intl.DateTimeFormat('en', { timeZone: group.timezone });
  } catch {
    return 'timezoneError' as const;
  }
  const intervals: [number, number][] = [];
  for (const slot of group.schedule ?? []) {
    if (
      !Number.isInteger(slot.dayOfWeek) ||
      slot.dayOfWeek < 0 ||
      slot.dayOfWeek > 6 ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.startTime) ||
      !Number.isInteger(slot.durationMinutes) ||
      slot.durationMinutes < 15 ||
      slot.durationMinutes > 480
    )
      return 'scheduleError' as const;
    const [hour, minute] = slot.startTime.split(':').map(Number);
    const start = slot.dayOfWeek * 1440 + hour * 60 + minute;
    const end = start + slot.durationMinutes;
    intervals.push([start, Math.min(end, 10_080)]);
    if (end > 10_080) intervals.push([0, end - 10_080]);
  }
  if (group.schedule && (group.schedule.length > 14 || group.schedule.length === 0))
    return 'scheduleError' as const;
  intervals.sort((a, b) => a[0] - b[0]);
  if (intervals.some(([start], i) => i > 0 && start < intervals[i - 1][1]))
    return 'scheduleError' as const;
  const timestamps = group.sessions.map(({ startsAt, endsAt }) => [startsAt, endsAt] as const);
  if (
    timestamps.some((pair) =>
      pair.some(
        (value) => !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(Date.parse(value))
      )
    )
  )
    return 'datedError' as const;
  const meetings = timestamps.map(([start, end]) => [Date.parse(start), Date.parse(end)]);
  meetings.sort((a, b) => a[0] - b[0]);
  if (meetings.some(([start, end], i) => end <= start || (i > 0 && start < meetings[i - 1][1])))
    return 'datedError' as const;
  const accounts = group.students.flatMap((student) =>
    student.father ? [student, student.father] : [student]
  );
  if (group.instructor) accounts.push(group.instructor);
  if (
    new Set(group.students.map(({ email }) => email.trim().toLowerCase())).size !==
      group.students.length ||
    accounts.some(
      ({ email, phone }) =>
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
        (!!phone && !/^\+?\d{9,15}$/.test(phone.trim()))
    )
  )
    return 'accountError' as const;
}

export function needsImportReview(group: GroupImportData) {
  return !!groupImportIssue(group);
}

interface GroupImportReviewProps {
  groups: GroupImportData[];
  excluded: number[];
  onChange: (groups: GroupImportData[]) => void;
  onExclude: (excluded: number[]) => void;
  disabled: boolean;
}

const groupFields = ['programName', 'courseName', 'levelName', 'timezone', 'meetingLink'] as const;
const accountFields = ['firstName', 'lastName', 'email', 'phone'] as const;

export function GroupImportReview({
  groups,
  excluded,
  onChange,
  onExclude,
  disabled,
}: GroupImportReviewProps) {
  const t = useTranslations('Academics.groupImport');
  const locale = useLocale();
  const [selected, setSelected] = useState(0);
  const [dates, setDates] = useState(importDates);
  const group = groups[selected];
  const rejected = excluded.includes(selected);
  const count = sessionCount(group);
  const issue = groupImportIssue(group);
  const set = (update: Partial<GroupImportData>) =>
    onChange(groups.map((item, index) => (index === selected ? { ...item, ...update } : item)));
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' });
  const selectClass = 'bg-background border-input h-9 w-full rounded-md border px-2 text-sm';
  const updateStudent = (index: number, value: GroupImportData['students'][number]) =>
    set({ students: group.students.map((student, i) => (i === index ? value : student)) });

  return (
    <fieldset disabled={disabled} className="grid min-w-0 gap-4">
      {groups.some((item) => item.sessions.length === 0) && (
        <div className="grid items-end gap-3 rounded-md border p-3 sm:grid-cols-3">
          <label className="grid gap-1 text-sm">
            {t('review.allStart')}
            <Input
              type="date"
              value={dates.startDate}
              onChange={(e) => setDates({ ...dates, startDate: e.target.value })}
            />
          </label>
          <label className="grid gap-1 text-sm">
            {t('review.allEnd')}
            <Input
              type="date"
              min={dates.startDate}
              value={dates.estimatedEndDate}
              onChange={(e) => setDates({ ...dates, estimatedEndDate: e.target.value })}
            />
          </label>
          <Button
            type="button"
            variant="outline"
            disabled={
              !dates.startDate ||
              !dates.estimatedEndDate ||
              dates.startDate > dates.estimatedEndDate
            }
            onClick={() =>
              onChange(
                groups.map((item, i) =>
                  item.sessions.length === 0 && !excluded.includes(i) ? { ...item, ...dates } : item
                )
              )
            }>
            {t('review.applyDates')}
          </Button>
        </div>
      )}
      <div className="grid min-w-0 items-start gap-4 md:grid-cols-[minmax(12rem,1fr)_minmax(0,3fr)]">
        <nav
          aria-label={t('review.groups')}
          className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2 md:max-h-[29rem]">
          {groups.map((item, index) => (
            <Button
              type="button"
              variant={selected === index ? 'secondary' : 'ghost'}
              key={index}
              aria-current={selected === index ? 'true' : undefined}
              onClick={() => setSelected(index)}
              className="h-auto min-h-9 w-full justify-start text-start whitespace-normal">
              <span>
                <span className="block">{importGroupTitle(item) || t('review.unnamed')}</span>
                <span className="text-muted-foreground text-xs">
                  {excluded.includes(index)
                    ? t('review.excluded')
                    : needsImportReview(item)
                      ? t('review.check')
                      : t('review.count', { count: sessionCount(item) })}
                </span>
              </span>
            </Button>
          ))}
        </nav>
        <div className="min-w-0 space-y-4 rounded-md border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">{importGroupTitle(group) || t('review.unnamed')}</h3>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                onExclude(
                  rejected ? excluded.filter((i) => i !== selected) : [...excluded, selected]
                )
              }>
              {t(rejected ? 'review.include' : 'review.reject')}
            </Button>
          </div>
          {issue ? (
            <p className="text-destructive text-sm" role="alert">
              {t(`review.${issue}`)}
            </p>
          ) : null}
          <div className="grid gap-2 sm:grid-cols-2">
            {groupFields.map((field) => (
              <label key={field} className="grid gap-1 text-sm">
                {t(`review.${field}`)}
                <Input
                  value={group[field] ?? ''}
                  onChange={(e) =>
                    set({ [field]: e.target.value || (field === 'meetingLink' ? undefined : '') })
                  }
                />
              </label>
            ))}
            <label className="grid gap-1 text-sm">
              {t('review.country')}
              <select
                className={selectClass}
                value={group.country}
                onChange={(e) => set({ country: e.target.value as Country })}>
                {Object.values(Country).map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
          </div>
          {group.sessions.length === 0 && (
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="grid gap-1 text-sm">
                {t('review.startDate')}
                <Input
                  type="date"
                  value={group.startDate ?? ''}
                  onChange={(e) => set({ startDate: e.target.value })}
                />
              </label>
              <label className="grid gap-1 text-sm">
                {t('review.endDate')}
                <Input
                  type="date"
                  min={group.startDate}
                  value={group.estimatedEndDate ?? ''}
                  onChange={(e) => set({ estimatedEndDate: e.target.value })}
                />
              </label>
              <p className="text-sm font-medium" role="status">
                {t('review.count', { count })}
              </p>
            </div>
          )}
          {group.schedule || group.sessions.length === 0 ? (
            <section className="space-y-2">
              <h4 className="text-sm font-semibold">{t('review.weekly')}</h4>
              {(group.schedule ?? []).map((slot, index) => {
                const update = (patch: Partial<typeof slot>) =>
                  set({
                    schedule: group.schedule?.map((item, i) =>
                      i === index ? { ...item, ...patch } : item
                    ),
                  });
                return (
                  <div
                    key={index}
                    className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                    <label className="grid gap-1 text-sm">
                      {t('review.day')}
                      <select
                        className={selectClass}
                        value={slot.dayOfWeek}
                        onChange={(e) => update({ dayOfWeek: Number(e.target.value) })}>
                        {Array.from({ length: 7 }, (_, day) => (
                          <option key={day} value={day}>
                            {weekday.format(new Date(Date.UTC(2024, 0, 7 + day)))}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="grid gap-1 text-sm">
                      {t('review.time')}
                      <Input
                        type="time"
                        value={slot.startTime}
                        onChange={(e) => update({ startTime: e.target.value })}
                      />
                    </label>
                    <label className="grid gap-1 text-sm">
                      {t('review.minutes')}
                      <Input
                        type="number"
                        min={15}
                        max={480}
                        value={slot.durationMinutes || ''}
                        onChange={(e) => update({ durationMinutes: Number(e.target.value) })}
                      />
                    </label>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        const slots = group.schedule?.filter((_, i) => index !== i);
                        set({ schedule: slots?.length ? slots : undefined });
                      }}>
                      {t('review.remove')}
                    </Button>
                  </div>
                );
              })}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={(group.schedule?.length ?? 0) >= 14}
                onClick={() =>
                  set({
                    schedule: [
                      ...(group.schedule ?? []),
                      { dayOfWeek: 1, startTime: '17:00', durationMinutes: 60 },
                    ],
                  })
                }>
                {t('review.addSlot')}
              </Button>
            </section>
          ) : null}
          {group.sessions.length > 0 && (
            <section className="space-y-2">
              <h4 className="text-sm font-semibold">{t('review.dated')}</h4>
              {group.sessions.map((session, index) => (
                <div key={index} className="grid gap-2 sm:grid-cols-2">
                  {(['startsAt', 'endsAt'] as const).map((field) => (
                    <label key={field} className="grid gap-1 text-sm">
                      {t(`review.${field}`)}
                      <Input
                        dir="ltr"
                        value={session[field]}
                        onChange={(e) =>
                          set({
                            sessions: group.sessions.map((item, i) =>
                              i === index ? { ...item, [field]: e.target.value } : item
                            ),
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
              ))}
            </section>
          )}
          <section className="space-y-2">
            <h4 className="text-sm font-semibold">{t('review.instructor')}</h4>
            {group.instructor ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {accountFields.map((field) => (
                  <label key={field} className="grid gap-1 text-sm">
                    {t(`review.${field}`)}
                    <Input
                      value={group.instructor?.[field] ?? ''}
                      onChange={(e) => {
                        const instructor = group.instructor!;
                        const value = e.target.value;
                        set({
                          instructor: {
                            ...instructor,
                            [field]: field === 'email' ? value : value || undefined,
                          },
                        });
                      }}
                    />
                  </label>
                ))}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => set({ instructor: undefined })}>
                  {t('review.removeInstructor')}
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => set({ instructor: { email: '' } })}>
                {t('review.addInstructor')}
              </Button>
            )}
          </section>
          <section className="space-y-2">
            <h4 className="text-sm font-semibold">
              {t('review.students', { count: group.students.length })}
            </h4>
            {group.students.map((student, index) => (
              <details key={index} className="rounded-md border p-2 text-sm">
                <summary className="cursor-pointer">
                  {[student.firstName, student.lastName].filter(Boolean).join(' ') ||
                    student.email ||
                    t('review.unnamed')}
                </summary>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {accountFields.map((field) => (
                    <label key={field} className="grid gap-1">
                      {t(`review.${field}`)}
                      <Input
                        value={student[field] ?? ''}
                        onChange={(e) =>
                          updateStudent(index, { ...student, [field]: e.target.value })
                        }
                      />
                    </label>
                  ))}
                </div>
                <h5 className="mt-3 font-semibold">{t('review.father')}</h5>
                {student.father ? (
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {accountFields.map((field) => (
                      <label key={field} className="grid gap-1">
                        {t(`review.${field}`)}
                        <Input
                          value={student.father?.[field] ?? ''}
                          onChange={(e) =>
                            updateStudent(index, {
                              ...student,
                              father: { ...student.father!, [field]: e.target.value },
                            })
                          }
                        />
                      </label>
                    ))}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => updateStudent(index, { ...student, father: undefined })}>
                      {t('review.removeFather')}
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => updateStudent(index, { ...student, father: { email: '' } })}>
                    {t('review.addFather')}
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => set({ students: group.students.filter((_, i) => i !== index) })}>
                  {t('review.removeStudent')}
                </Button>
              </details>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={group.students.length >= 100}
              onClick={() => set({ students: [...group.students, { email: '' }] })}>
              {t('review.addStudent')}
            </Button>
          </section>
        </div>
      </div>
    </fieldset>
  );
}
