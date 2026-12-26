'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Input } from '@/components/atoms/input';
import { Label } from '@/components/atoms/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/atoms/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/atoms/tabs';
import { useGroups } from '@/lib/hooks/academics/use-academics.hook';
import { useAuthUser } from '@/lib/hooks/user/use-user.hook';
import { attendanceAccess } from '@/lib/utils/academics/attendance-access';
import { AttendanceReportTab } from './attendance-report-tab';
import { ALL, defaultFrom, exclusiveEnd, type AttendanceFilters } from './attendance-filters';
import { SessionsTab } from './sessions-tab';
import { SupervisorVisitsTab } from './supervisor-visits-tab';

type TabKey = 'sessions' | 'students' | 'instructors' | 'visits';

/**
 * Attendance of the group sessions. The Sessions tab is for everyone with access; the report tabs
 * (students, instructors) and the supervisor visit log appear by role. The server enforces the same rules.
 */
export function SessionsAttendanceScreen() {
  const tPage = useTranslations('SessionsAttendance');
  const { data: user } = useAuthUser();
  const access = attendanceAccess(user);
  const [tab, setTab] = useState<TabKey>('sessions');
  const [groupId, setGroupId] = useState(ALL);
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState('');

  const { data: groups = [] } = useGroups({});
  // A supervisor works with the groups they supervise only; the server already scopes what they receive.
  const visibleGroups = useMemo(
    () =>
      access.ownGroupsOnly ? groups.filter((group) => group.supervisorId === user?._id) : groups,
    [groups, access.ownGroupsOnly, user?._id]
  );
  const supervisedGroupIds = useMemo(
    () => (access.ownGroupsOnly ? new Set(visibleGroups.map((group) => group._id)) : undefined),
    [visibleGroups, access.ownGroupsOnly]
  );
  const instructors = useMemo(() => {
    const byId = new Map<string, string>();
    for (const group of visibleGroups) {
      if (group.teacherId && group.teacherName) byId.set(group.teacherId, group.teacherName);
    }
    return [...byId]
      .map(([id, name]) => ({ id, name }))
      .toSorted((a, b) => a.name.localeCompare(b.name));
  }, [visibleGroups]);

  const filters: AttendanceFilters = {
    ...(groupId === ALL ? {} : { groupId }),
    ...(from ? { from } : {}),
    ...(to ? { to: exclusiveEnd(to) } : {}),
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{tPage('title')}</h1>
        <p className="text-muted-foreground">{tPage('description')}</p>
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <div className="space-y-1">
          <Label htmlFor="att-group">{tPage('group')}</Label>
          <Select value={groupId} onValueChange={setGroupId}>
            <SelectTrigger id="att-group" className="w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{tPage('allGroups')}</SelectItem>
              {visibleGroups.map((group) => (
                <SelectItem key={group._id} value={group._id}>
                  {group.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="att-from">{tPage('from')}</Label>
          <Input
            id="att-from"
            type="date"
            value={from}
            max={to || undefined}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="att-to">{tPage('to')}</Label>
          <Input
            id="att-to"
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>
      </div>

      <Tabs value={tab} onValueChange={(value) => setTab(value as TabKey)}>
        <TabsList>
          <TabsTrigger value="sessions">{tPage('tabs.sessions')}</TabsTrigger>
          {access.students ? (
            <TabsTrigger value="students">{tPage('tabs.students')}</TabsTrigger>
          ) : null}
          {access.instructors ? (
            <TabsTrigger value="instructors">{tPage('tabs.instructors')}</TabsTrigger>
          ) : null}
          {access.visits ? <TabsTrigger value="visits">{tPage('tabs.visits')}</TabsTrigger> : null}
        </TabsList>
        <TabsContent value="sessions" className="pt-4">
          <SessionsTab
            filters={filters}
            instructors={instructors}
            groupIds={supervisedGroupIds}
            showSupervisor={access.visits}
          />
        </TabsContent>
        {access.students ? (
          <TabsContent value="students" className="pt-4">
            <AttendanceReportTab groupBy="student" filters={filters} />
          </TabsContent>
        ) : null}
        {access.instructors ? (
          <TabsContent value="instructors" className="pt-4">
            <AttendanceReportTab groupBy="instructor" filters={filters} />
          </TabsContent>
        ) : null}
        {access.visits ? (
          <TabsContent value="visits" className="pt-4">
            <SupervisorVisitsTab filters={filters} />
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}
