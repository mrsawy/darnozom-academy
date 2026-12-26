'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/atoms/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/atoms/dialog';
import MultipleSelector, { type Option } from '@/components/molecules/multi-select/multi-select';
import { SubscriptionForm } from '@/components/organs/billing/subscription-form';
import {
  useAddStudentWithSubscription,
  useStudentCandidates,
} from '@/lib/hooks/academics/use-academics.hook';

/**
 * Two steps in one modal: pick a student, then fill in their subscription. The student only joins
 * the group (and the table) when the subscription is saved; "change student" goes back to step one.
 * Saving closes the modal at once: the row shows immediately and is rolled back if the server refuses.
 */
export function AddStudentDialog({
  groupId,
  open,
  onOpenChange,
}: {
  groupId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('Academics');
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<Option | null>(null);
  const { data: candidates = [] } = useStudentCandidates(groupId, search);
  const addStudent = useAddStudentWithSubscription();

  const candidateOptions: Option[] = candidates.map((candidate) => ({
    value: candidate._id,
    label:
      `${candidate.firstName ?? ''} ${candidate.lastName ?? ''}`.trim() +
      ` (${candidate.email ?? candidate.username ?? ''})` +
      (candidate.phone ? ` · ${candidate.phone}` : ''),
  }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('students.addTitle')}</DialogTitle>
        </DialogHeader>
        {picked ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium">{picked.label}</p>
              <Button variant="ghost" size="sm" onClick={() => setPicked(null)}>
                {t('students.changeStudent')}
              </Button>
            </div>
            <SubscriptionForm
              students={[{ _id: picked.value, name: picked.label }]}
              lockedStudentId={picked.value}
              defaultGroupId={groupId}
              isSubmitting={addStudent.isPending}
              onSubmit={(data) => {
                addStudent.mutate({
                  groupId,
                  studentId: picked.value,
                  // The table shows the plain name, not the search label's email and phone.
                  name: picked.label.replace(/\s*\(.*$/, ''),
                  subscription: data,
                });
                onOpenChange(false);
              }}
            />
          </div>
        ) : (
          <MultipleSelector
            className="bg-background border-primary/40 hover:border-primary min-h-11 border-2"
            inputProps={{ className: 'placeholder:text-foreground/60 min-w-40' }}
            value={[]}
            paginatedOptions={candidateOptions}
            onSearchChange={setSearch}
            onChange={(next) => setPicked(next[0] ?? null)}
            maxSelected={1}
            placeholder={t('students.search')}
            triggerSearchOnFocus
            hideClearAllButton
            emptyIndicator={
              <p className="text-muted-foreground py-4 text-center text-sm">
                {t('students.noCandidates')}
              </p>
            }
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
