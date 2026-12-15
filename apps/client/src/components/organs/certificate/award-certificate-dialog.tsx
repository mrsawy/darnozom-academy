'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Award } from 'lucide-react';
import { Button } from '@/components/atoms/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/atoms/dialog';
import { Input } from '@/components/atoms/input';
import { Label } from '@/components/atoms/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/atoms/select';
import { useAwardCertificate } from '@/lib/hooks/certificate/use-certificate.hook';
import { CertificateType } from '@/lib/types/certificate/certificate';
import type { IGroupDetail } from '@/lib/types/academics/academics';

/** The instructor picks a student and a certificate type; the name and date can be changed before it is issued. */
export function AwardCertificateDialog({ group }: { group: IGroupDetail }) {
  const t = useTranslations('Certificates');
  const id = useId();
  const award = useAwardCertificate();
  const [open, setOpen] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [type, setType] = useState<CertificateType>(CertificateType.GROUP);
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [issuedAt, setIssuedAt] = useState('');

  return (
    <Dialog open={open} onOpenChange={(next) => !award.isPending && setOpen(next)}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Award className="size-4" />
          {t('award.button')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!studentId || award.isPending) return;
            award.mutate(
              {
                groupId: group._id,
                studentId,
                type,
                ...(nameAr.trim() ? { nameAr: nameAr.trim() } : {}),
                ...(nameEn.trim() ? { nameEn: nameEn.trim() } : {}),
                ...(issuedAt ? { issuedAt } : {}),
              },
              { onSuccess: () => setOpen(false) }
            );
          }}>
          <DialogHeader>
            <DialogTitle>{t('award.title')}</DialogTitle>
            <DialogDescription>{t('award.hint')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label>{t('table.student')}</Label>
              <Select value={studentId} onValueChange={setStudentId}>
                <SelectTrigger aria-label={t('table.student')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {group.students.map((s) => (
                    <SelectItem key={s.studentId} value={s.studentId}>
                      {group.people[s.studentId] ?? s.studentId}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>{t('award.type')}</Label>
              <Select value={type} onValueChange={(v) => setType(v as CertificateType)}>
                <SelectTrigger aria-label={t('award.type')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.values(CertificateType).map((value) => (
                    <SelectItem key={value} value={value}>
                      {t(`award.types.${value}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor={`${id}-ar`}>{t('award.nameAr')}</Label>
                <Input
                  id={`${id}-ar`}
                  dir="rtl"
                  value={nameAr}
                  onChange={(e) => setNameAr(e.target.value)}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor={`${id}-en`}>{t('award.nameEn')}</Label>
                <Input
                  id={`${id}-en`}
                  dir="ltr"
                  value={nameEn}
                  onChange={(e) => setNameEn(e.target.value)}
                />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${id}-date`}>{t('award.date')}</Label>
              <Input
                id={`${id}-date`}
                type="date"
                value={issuedAt}
                onChange={(e) => setIssuedAt(e.target.value)}
              />
              <p className="text-muted-foreground text-xs">{t('award.nameDateHint')}</p>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={award.isPending}>
              {t('award.cancel')}
            </Button>
            <Button type="submit" disabled={!studentId || award.isPending}>
              {t('award.submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
