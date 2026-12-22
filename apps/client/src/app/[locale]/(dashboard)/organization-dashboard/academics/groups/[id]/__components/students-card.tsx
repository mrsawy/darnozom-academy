'use client';

import { Fragment, useState } from 'react';
import { useTranslations } from 'next-intl';
import { FinalResult, GroupStatus, GroupStudentStatus } from '@darnozom/shared-types';
import { Button } from '@/components/atoms/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card';
import MultipleSelector, { type Option } from '@/components/molecules/multi-select/multi-select';
import { Switch } from '@/components/atoms/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/atoms/table';
import type { IGroupDetail, IGroupStudent } from '@/lib/types/academics/academics';
import {
  useAddStudent,
  useRemoveStudent,
  useSetWhatsapp,
  useStudentCandidates,
} from '@/lib/hooks/academics/use-academics.hook';
import { useSetFinalResultMutation } from '@/lib/hooks/certificate/use-certificate.hook';
import { PaymentStatusBadge } from '@/components/organs/billing/payment-status-badge';
import { SubscriptionForm } from '@/components/organs/billing/subscription-form';
import { useCreateSubscription } from '@/lib/hooks/billing/use-billing.hook';
import { StudentDetailDialog } from './student-detail-dialog';

const isWithdrawn = (student: IGroupStudent) => student.status === GroupStudentStatus.WITHDRAWN;

export function StudentsCard({
  group,
  disabled,
  embedded = false,
  hidePayment = false,
}: {
  group: IGroupDetail;
  disabled: boolean;
  /** Render without its own Card so a parent card can group it with siblings. */
  embedded?: boolean;
  /** Hide the payment column (teachers do not see fees). */
  hidePayment?: boolean;
}) {
  const t = useTranslations('Academics');
  const tCert = useTranslations('Certificates');
  const [search, setSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const { data: candidates = [] } = useStudentCandidates(disabled ? '' : group._id, search);
  const [pendingStudent, setPendingStudent] = useState<Option | null>(null);
  const createSubscription = useCreateSubscription();
  const addStudent = useAddStudent();
  const removeStudent = useRemoveStudent();
  const setWhatsapp = useSetWhatsapp();
  const setFinalResult = useSetFinalResultMutation();

  const labelOf = (id: string) => group.people[id] ?? id;
  const activeStudents: Option[] = group.students
    .filter((student) => !isWithdrawn(student))
    .map((student) => ({ value: student.studentId, label: labelOf(student.studentId) }));
  const candidateOptions: Option[] = candidates.map((candidate) => ({
    value: candidate._id,
    label:
      `${candidate.firstName ?? ''} ${candidate.lastName ?? ''}`.trim() +
      ` (${candidate.email ?? candidate.username ?? ''})` +
      (candidate.phone ? ` · ${candidate.phone}` : ''),
  }));

  /** The selector is the group's roster: picking a student adds them, removing a chip withdraws them. */
  const syncRoster = (next: Option[]) => {
    const nextIds = new Set(next.map((option) => option.value));
    const currentIds = new Set(activeStudents.map((option) => option.value));
    for (const option of next) {
      if (!currentIds.has(option.value)) setPendingStudent(option);
    }
    for (const option of activeStudents) {
      if (!nextIds.has(option.value))
        removeStudent.mutate({ id: group._id, studentId: option.value });
    }
  };

  const started = group.status === GroupStatus.RUNNING || group.status === GroupStatus.COMPLETED;

  const Wrapper = embedded ? Fragment : Card;

  return (
    <Wrapper>
      <CardHeader>
        <CardTitle>{`${t('students.title')} (${group.students.length})`}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('name')}</TableHead>
              {hidePayment ? null : <TableHead>{t('students.payment')}</TableHead>}
              <TableHead>{t('students.whatsapp')}</TableHead>
              {started ? <TableHead>{tCert('finalResult.title')}</TableHead> : null}
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {group.students.map((student) => (
              <TableRow
                key={student.studentId}
                className="cursor-pointer"
                onClick={() => setSelectedStudentId(student.studentId)}>
                <TableCell>
                  <span className="hover:underline">
                    {group.people[student.studentId] ?? student.studentId}
                  </span>
                  {isWithdrawn(student) ? (
                    <span className="text-muted-foreground ms-2 text-sm">
                      {t('students.withdrawn')}
                    </span>
                  ) : null}
                </TableCell>
                {hidePayment ? null : (
                  <TableCell>
                    <PaymentStatusBadge status={student.paymentStatus} />
                  </TableCell>
                )}
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <Switch
                    checked={student.whatsappAdded}
                    disabled={disabled || isWithdrawn(student)}
                    onCheckedChange={(whatsappAdded) =>
                      setWhatsapp.mutate({
                        id: group._id,
                        studentId: student.studentId,
                        whatsappAdded,
                      })
                    }
                    aria-label={t('students.whatsapp')}
                  />
                </TableCell>
                {started ? (
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant={student.finalResult === FinalResult.PASS ? 'default' : 'outline'}
                        className={
                          student.finalResult === FinalResult.PASS
                            ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                            : ''
                        }
                        disabled={disabled || isWithdrawn(student) || setFinalResult.isPending}
                        onClick={() =>
                          setFinalResult.mutate({
                            groupId: group._id,
                            studentId: student.studentId,
                            finalResult: FinalResult.PASS,
                          })
                        }>
                        {tCert('finalResult.pass')}
                      </Button>
                      <Button
                        size="sm"
                        variant={
                          student.finalResult === FinalResult.FAIL ? 'destructive' : 'outline'
                        }
                        disabled={disabled || isWithdrawn(student) || setFinalResult.isPending}
                        onClick={() =>
                          setFinalResult.mutate({
                            groupId: group._id,
                            studentId: student.studentId,
                            finalResult: FinalResult.FAIL,
                          })
                        }>
                        {tCert('finalResult.fail')}
                      </Button>
                    </div>
                  </TableCell>
                ) : null}
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={disabled || isWithdrawn(student)}
                    onClick={() =>
                      removeStudent.mutate({ id: group._id, studentId: student.studentId })
                    }>
                    {t('remove')}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {pendingStudent && !disabled ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">{pendingStudent.label}</p>
            <SubscriptionForm
              students={[{ _id: pendingStudent.value, name: pendingStudent.label }]}
              lockedStudentId={pendingStudent.value}
              defaultGroupId={group._id}
              isSubmitting={addStudent.isPending || createSubscription.isPending}
              onSubmit={(data) =>
                addStudent.mutate(
                  { id: group._id, studentId: pendingStudent.value },
                  {
                    onSuccess: () =>
                      createSubscription.mutate(data, {
                        onSuccess: () => setPendingStudent(null),
                      }),
                  }
                )
              }
            />
            <Button variant="ghost" size="sm" onClick={() => setPendingStudent(null)}>
              {t('cancel')}
            </Button>
          </div>
        ) : null}
        {disabled || pendingStudent ? null : (
          <MultipleSelector
            className="bg-background border-primary/40 hover:border-primary min-h-11 border-2 shadow-sm"
            inputProps={{ className: 'placeholder:text-foreground/60 min-w-40' }}
            value={activeStudents}
            paginatedOptions={[...activeStudents, ...candidateOptions]}
            onSearchChange={setSearch}
            onChange={syncRoster}
            disabled={addStudent.isPending || removeStudent.isPending}
            placeholder={t('students.search')}
            hidePlaceholderWhenSelected
            triggerSearchOnFocus
            hideClearAllButton
            emptyIndicator={
              <p className="text-muted-foreground py-4 text-center text-sm">
                {t('students.noCandidates')}
              </p>
            }
          />
        )}
      </CardContent>
      <StudentDetailDialog
        studentId={selectedStudentId}
        onOpenChange={(open) => {
          if (!open) setSelectedStudentId(null);
        }}
      />
    </Wrapper>
  );
}
