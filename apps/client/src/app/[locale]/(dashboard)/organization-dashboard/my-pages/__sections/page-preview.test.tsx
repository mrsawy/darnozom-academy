import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import ar from '../../../../../../../messages/ar.json';
import en from '../../../../../../../messages/en.json';
import CourseShowcase from './courseShowcase/courseShowcase.section';
import PricingSection from './pricing/pricing.section';

describe('page builder previews', () => {
  it.each([
    ['ar', ar, 'بواسطة'],
    ['en', en, 'by'],
  ] as const)('renders an inline-editable instructor in %s', (locale, messages, by) => {
    const { render: CoursePreview, defaultProps } = CourseShowcase();
    const instructor = <span data-testid="editable-instructor">Ada</span>;
    const courses = [
      { ...defaultProps.courses[0], category: 'Development' },
      { ...defaultProps.courses[1], category: 'Development' },
    ].map((course) => ({ ...course, instructor: instructor as unknown as string }));

    render(
      <NextIntlClientProvider
        locale={locale}
        messages={messages}
        timeZone="UTC"
        onError={(error) => {
          throw error;
        }}>
        <CoursePreview showFilters="yes" courses={courses} />
      </NextIntlClientProvider>
    );

    for (const name of screen.getAllByTestId('editable-instructor')) {
      // eslint-disable-next-line testing-library/no-node-access -- asserting on structure that has no accessible role/label
      expect(name.parentElement).toHaveTextContent(`${by} Ada`);
    }
    expect(screen.getAllByRole('button', { name: 'Development' })).toHaveLength(1);
  });

  it('renders pricing features and uses the default label for blank custom text', () => {
    const { render: PricingPreview, defaultProps } = PricingSection();
    const plans = [
      {
        ...defaultProps.plans[0],
        features: <input value={'First feature\nSecond feature'} readOnly />,
        customButtonText: '   ',
      },
      { customButtonText: '  Start Free Trial  ' },
    ];

    render(
      <NextIntlClientProvider locale="ar" messages={ar} timeZone="UTC">
        <PricingPreview
          buttonText={defaultProps.buttonText}
          plans={plans as unknown as React.ComponentProps<typeof PricingPreview>['plans']}
        />
      </NextIntlClientProvider>
    );

    expect(within(screen.getAllByRole('list')[0]).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('First feature')).toBeInTheDocument();
    expect(screen.getByText('Second feature')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Get Started' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start Free Trial' })).toHaveTextContent(
      'Start Free Trial'
    );
  });
});
