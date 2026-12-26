'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { GroupPayModel } from '@darnozom/shared-types';
import { LoadingState } from '@/components/atoms/loading-state';
import { Badge } from '@/components/atoms/badge';
import { Button } from '@/components/atoms/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card';
import { GroupPayRuleDialog } from '@/components/organs/payroll/group-pay-rule-dialog/group-pay-rule-dialog';
import {
  useGroupPayRulesForGroup,
  useRemoveGroupPayRule,
} from '@/lib/hooks/payroll/use-payroll.hook';
import { useSessions } from '@/lib/hooks/academics/use-academics.hook';
import type { IGroupDetail } from '@/lib/types/academics/academics';
import { formatPayrollAmount } from '@/lib/utils/payroll/format-payroll';

/** Sets how this group's teacher is paid, so payroll can be configured without leaving the group page. */
export function GroupPayRuleCard({ group, disabled }: { group: IGroupDetail; disabled: boolean }) {
  const t = useTranslations('Payroll');
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const { data: rules = [], isLoading } = useGroupPayRulesForGroup(group._id);
  const removeRule = useRemoveGroupPayRule();

  const teacherId = group.teacherId;
  const rule = teacherId
    ? rules.find((r) => r.groupId === group._id && r.teacherId === teacherId)
    : undefined;

  // Sessions are only needed to suggest a start date for a new rule, so fetch them when that dialog opens.
  const { data: sessions = [] } = useSessions({ groupId: group._id }, open && !rule);

  // A new rule starts with the group: its first session, else the group's start date.
  const firstSession = sessions
    .map((s) => new Date(s.startsAt))
    .filter((d) => !Number.isNaN(d.getTime()))
    .toSorted((a, b) => a.getTime() - b.getTime())[0];
  const defaultEffectiveFrom = firstSession
    ? new Intl.DateTimeFormat('en-CA', { timeZone: group.timezone }).format(firstSession)
    : (group.startDate?.slice(0, 10) ?? undefined);

  const value = rule
    ? rule.model === GroupPayModel.PERCENT_OF_SUBSCRIPTIONS
      ? t('ruleValue.PERCENT_OF_SUBSCRIPTIONS', { rate: rule.rate })
      : t(`ruleValue.${rule.model}`, {
          amount: formatPayrollAmount(rule.rate, rule.currency, locale),
        })
    : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('groupCardTitle')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {teacherId ? (
          <>
            {rule ? (
              <div className="space-y-1">
                <Badge variant="outline" className="text-xs">
                  {t(`groupModels.${rule.model}`)}
                </Badge>
                <div className="font-mono">{value}</div>
                <div className="text-muted-foreground text-xs">
                  {t('effectiveFrom')}: {new Date(rule.effectiveFrom).toLocaleDateString(locale)}
                </div>
              </div>
            ) : isLoading ? (
              <LoadingState className="py-4" spinnerClassName="size-6" />
            ) : (
              <p className="text-muted-foreground text-sm">{t('noRuleForGroup')}</p>
            )}
            <div className="flex gap-2">
              <Button size="sm" disabled={disabled} onClick={() => setOpen(true)}>
                {rule ? t('editRule') : t('addRule')}
              </Button>
              {rule ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={disabled || removeRule.isPending}
                  onClick={() => removeRule.mutate(rule._id)}>
                  {t('removeRule')}
                </Button>
              ) : null}
            </div>
            <GroupPayRuleDialog
              open={open}
              onOpenChange={setOpen}
              rule={rule ?? null}
              fixed={{
                groupId: group._id,
                groupName: group.label,
                teacherId,
                teacherName: group.people[teacherId] ?? teacherId,
                defaultEffectiveFrom,
              }}
            />
          </>
        ) : (
          <p className="text-muted-foreground text-sm">{t('assignTeacherFirst')}</p>
        )}
      </CardContent>
    </Card>
  );
}
