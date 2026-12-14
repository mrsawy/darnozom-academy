'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { CheckCircle2, BookOpen, PackageCheck, Download } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ROUTE_BOOKS, ROUTE_HOME } from '@/lib/data/constants/routes.constants';

export default function CheckoutSuccessPage() {
  const t = useTranslations('checkout.successPage');
  const searchParams = useSearchParams();
  const orderId =
    searchParams.get('order_id') || 'ORD-' + Math.floor(100_000 + Math.random() * 900_000);

  return (
    <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
      <Card className="overflow-hidden border-emerald-500/20 text-center shadow-md">
        <div className="flex items-center justify-center bg-emerald-500/10 py-8">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-600">
            <CheckCircle2 className="h-10 w-10" />
          </div>
        </div>

        <CardContent className="space-y-6 p-6 sm:p-8">
          <div>
            <h1 className="text-foreground text-2xl font-extrabold sm:text-3xl">{t('title')}</h1>
            <p className="text-muted-foreground mx-auto mt-2 max-w-md text-sm">{t('subtitle')}</p>
          </div>

          {/* Order ID Box */}
          <div className="bg-muted/40 mx-auto max-w-sm rounded-xl border p-4 text-center">
            <span className="text-muted-foreground mb-1 block text-xs font-semibold tracking-wider uppercase">
              {t('orderReference')}
            </span>
            <span className="text-primary font-mono text-sm font-bold select-all sm:text-base">
              {orderId}
            </span>
          </div>

          <div className="text-muted-foreground grid grid-cols-1 gap-4 border-t pt-6 text-start text-xs sm:grid-cols-2">
            <div className="bg-card flex gap-3 rounded-lg border p-3">
              <PackageCheck className="text-primary mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <strong className="text-foreground mb-0.5 block text-sm">
                  {t('physicalOrdersTitle')}
                </strong>
                <span>{t('physicalOrdersDesc')}</span>
              </div>
            </div>

            <div className="bg-card flex gap-3 rounded-lg border p-3">
              <Download className="text-primary mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <strong className="text-foreground mb-0.5 block text-sm">
                  {t('digitalOrdersTitle')}
                </strong>
                <span>{t('digitalOrdersDesc')}</span>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col justify-center gap-3 pt-4 sm:flex-row">
            <Button asChild size="lg" className="gap-2">
              <Link href={ROUTE_BOOKS}>
                <BookOpen className="h-4 w-4" />
                <span>{t('continueBrowsing')}</span>
              </Link>
            </Button>

            <Button asChild size="lg" variant="outline">
              <Link href={ROUTE_HOME}>
                <span>{t('backToHome')}</span>
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
