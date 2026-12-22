import { describe, expect, it } from 'vitest';
import { TWEAKCN_THEMES } from './tweakcn-themes';
import { buildThemeCss, contrastRatio, ensureReadable } from './theme-utils';

describe('ensureReadable', () => {
  it('replaces a text colour that is nearly the same as its background', () => {
    const fixed = ensureReadable({
      'sidebar-accent': 'oklch(0.9 0.02 250)',
      'sidebar-accent-foreground': 'oklch(0.85 0.03 250)',
    });
    expect(
      contrastRatio(fixed['sidebar-accent'], fixed['sidebar-accent-foreground'])
    ).toBeGreaterThan(4.5);
  });

  it('keeps pairs that already read well', () => {
    const tokens = { accent: '#e6f3ec', 'accent-foreground': '#0f291e' };
    expect(ensureReadable(tokens)).toEqual(tokens);
  });

  it('leaves values it cannot evaluate alone', () => {
    const tokens = {
      accent: 'color-mix(in oklab, red 18%, white)',
      'accent-foreground': 'var(--foreground)',
    };
    expect(ensureReadable(tokens)).toEqual(tokens);
  });

  it('makes the selected sidebar tab readable in every preset, light and dark', () => {
    for (const theme of TWEAKCN_THEMES) {
      for (const mode of ['light', 'dark'] as const) {
        const tokens = ensureReadable(theme[mode]);
        const ratio = contrastRatio(tokens['sidebar-accent'], tokens['sidebar-accent-foreground']);
        expect({ theme: theme.id, mode, ok: ratio === null || ratio >= 4.5 }).toEqual({
          theme: theme.id,
          mode,
          ok: true,
        });
      }
    }
  });

  it('applies the correction to the generated CSS', () => {
    expect(buildThemeCss({ themeId: 'twitter', primaryColor: '', secondaryColor: '' })).toContain(
      '--sidebar-accent-foreground:'
    );
  });
});
