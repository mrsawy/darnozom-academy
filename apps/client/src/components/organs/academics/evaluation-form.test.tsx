import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { SUPERVISION_CRITERIA } from '@darnozom/shared-types';
import { EvaluationForm } from './evaluation-form';

vi.mock('next-intl', () => ({
  // eslint-disable-next-line unicorn/consistent-function-scoping -- vitest hoists vi.mock before module variables
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key}:${Object.values(values).join('/')}` : key,
  useLocale: () => 'en',
}));

const rating = (criterion: string) => screen.getByRole('radiogroup', { name: `supervision.criteria.${criterion}` });
const checkedStar = (criterion: string) =>
  within(rating(criterion)).getByRole('radio', { checked: true });

describe('EvaluationForm', () => {
  it('offers a star rating for each of the five criteria', () => {
    render(<EvaluationForm onSubmit={vi.fn()} isSubmitting={false} />);
    for (const criterion of SUPERVISION_CRITERIA) {
      expect(rating(criterion)).toBeInTheDocument();
      expect(within(rating(criterion)).getAllByRole('radio')).toHaveLength(5);
    }
  });

  it('offers a note field for each criterion and one general note', () => {
    render(<EvaluationForm onSubmit={vi.fn()} isSubmitting={false} />);
    for (const criterion of SUPERVISION_CRITERIA) {
      expect(screen.getByLabelText(`supervision.notes.${criterion}`)).toBeInTheDocument();
    }
    expect(screen.getByLabelText('supervision.notes.general')).toBeInTheDocument();
  });

  it('starts every score at 4 stars, "very good"', () => {
    render(<EvaluationForm onSubmit={vi.fn()} isSubmitting={false} />);
    for (const criterion of SUPERVISION_CRITERIA) {
      expect(checkedStar(criterion)).toHaveAccessibleName('supervision.starLabel:4/5');
    }
  });

  it('prefills from an existing evaluation when editing', () => {
    render(
      <EvaluationForm
        initial={{
          commitment: 5,
          teaching: 4,
          pedagogy: 3,
          contentAdherence: 2,
          technicalQuality: 1,
          notes: { general: 'Earlier note.' },
        }}
        onSubmit={vi.fn()}
        isSubmitting={false}
      />
    );
    expect(checkedStar('commitment')).toHaveAccessibleName('supervision.starLabel:5/5');
    expect(checkedStar('technicalQuality')).toHaveAccessibleName('supervision.starLabel:1/5');
    expect(screen.getByLabelText('supervision.notes.general')).toHaveValue('Earlier note.');
  });

  it('changes a score by clicking a star', () => {
    render(<EvaluationForm onSubmit={vi.fn()} isSubmitting={false} />);
    fireEvent.click(within(rating('teaching')).getByRole('radio', { name: 'supervision.starLabel:2/5' }));
    expect(checkedStar('teaching')).toHaveAccessibleName('supervision.starLabel:2/5');
    expect(checkedStar('commitment')).toHaveAccessibleName('supervision.starLabel:4/5');
  });

  it('submits five integers (4 by default) and the notes', () => {
    const onSubmit = vi.fn();
    render(<EvaluationForm onSubmit={onSubmit} isSubmitting={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'supervision.submit' }));
    expect(onSubmit).toHaveBeenCalledWith({
      commitment: 4,
      teaching: 4,
      pedagogy: 4,
      contentAdherence: 4,
      technicalQuality: 4,
      notes: {},
    });
  });

  it('submits the stars the supervisor picked', () => {
    const onSubmit = vi.fn();
    render(<EvaluationForm onSubmit={onSubmit} isSubmitting={false} />);
    fireEvent.click(within(rating('pedagogy')).getByRole('radio', { name: 'supervision.starLabel:5/5' }));
    fireEvent.click(screen.getByRole('button', { name: 'supervision.submit' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ pedagogy: 5, commitment: 4 }));
  });

  it('disables the button while a submission is in flight, so one click is one evaluation', () => {
    render(<EvaluationForm onSubmit={vi.fn()} isSubmitting />);
    expect(screen.getByRole('button', { name: 'supervision.submit' })).toBeDisabled();
  });
});
