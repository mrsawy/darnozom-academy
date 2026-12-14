import { setRequestLocale } from 'next-intl/server';
import PricingContentSection from './__sections/pricing-content-section';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{
    locale: string;
  }>;
}

export default async function PricingPage({ params }: Props) {
  const { locale } = await params;
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- next-intl API; moving to next/root-params is a separate migration
  setRequestLocale(locale);

  return (
    <div className="bg-dz-paper text-dz-ink relative min-h-screen w-full">
      <PricingContentSection />
    </div>
  );
}
