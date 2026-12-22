import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ICourse } from '@/lib/types/academics/academics';
import { CurriculumEditor } from './curriculum-editor';

vi.mock('next-intl', () => ({
  // eslint-disable-next-line unicorn/consistent-function-scoping -- vi.mock factories are hoisted
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key}:${JSON.stringify(values)}` : key,
  useLocale: () => 'en',
}));

const course = (id: string, name: string) => ({ _id: id, name }) as ICourse;
const catalog = [course('a', 'Aqeedah'), course('b', 'Fiqh')];

describe('CurriculumEditor', () => {
  it('pins a taught course: no removal, count cannot drop below the sessions held', () => {
    render(
      <CurriculumEditor
        value={[
          { courseId: 'a', sessionCount: 4 },
          { courseId: 'b', sessionCount: 4 },
        ]}
        onChange={vi.fn()}
        catalog={catalog}
        taught={{ a: 3 }}
      />
    );
    expect(screen.getByText('curriculum.taughtSome:{"done":3,"total":4}')).toBeInTheDocument();
    const [removeA, removeB] = screen.getAllByRole('button', { name: 'curriculum.remove' });
    expect(removeA).toBeDisabled();
    expect(removeB).toBeEnabled();
    const [countA, countB] = screen.getAllByLabelText('curriculum.sessions');
    expect(countA).toHaveAttribute('min', '3');
    expect(countB).toHaveAttribute('min', '1');
  });
});
