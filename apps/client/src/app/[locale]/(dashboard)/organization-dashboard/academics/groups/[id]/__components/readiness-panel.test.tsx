import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReadinessKey } from '@darnozom/shared-types';
import { ReadinessPanel } from './readiness-panel';

vi.mock('next-intl', () => ({
  // eslint-disable-next-line unicorn/consistent-function-scoping -- vi.mock factories are hoisted and cannot reference outer-scope helpers
  useTranslations: () => (key: string) => key,
  useLocale: () => 'en',
}));

const items = (done: boolean) => Object.values(ReadinessKey).map((key) => ({ key, done }));

describe('ReadinessPanel', () => {
  it('lists all five readiness items', () => {
    render(
      <ReadinessPanel
        readiness={{ ready: false, items: items(false) }}
        contentSent={false}
        disabled={false}
        onToggleContentSent={vi.fn()}
      />
    );
    for (const key of Object.values(ReadinessKey))
      expect(screen.getByText(`readiness.items.${key}`)).toBeInTheDocument();
  });

  it('shows the hint while items are missing', () => {
    render(
      <ReadinessPanel
        readiness={{ ready: false, items: items(false) }}
        contentSent={false}
        disabled={false}
        onToggleContentSent={vi.fn()}
      />
    );
    expect(screen.getByText('readiness.notReadyHint')).toBeInTheDocument();
  });

  it('has no "mark ready" button: a complete checklist moves the group on by itself', () => {
    render(
      <ReadinessPanel
        readiness={{ ready: true, items: items(true) }}
        contentSent
        disabled={false}
        onToggleContentSent={vi.fn()}
      />
    );
    expect(screen.queryByRole('button', { name: 'readiness.markReady' })).not.toBeInTheDocument();
    expect(screen.queryByText('readiness.notReadyHint')).not.toBeInTheDocument();
  });
});
