import { TWEAKCN_THEMES, type PresetTheme, type ThemeTokens } from './tweakcn-themes';

/** Mirrors the platform's own palette in globals.css (:root --primary / --secondary). */
export const DEFAULT_PRIMARY_COLOR = '#9a5b2e';
export const DEFAULT_SECONDARY_COLOR = '#efdfcb';

export const DEFAULT_THEME_ID = 'default';
export const CUSTOM_THEME_ID = 'custom';

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export function isHexColor(value: string): boolean {
  return HEX_COLOR.test(value);
}

export function findPresetTheme(themeId: string): PresetTheme | undefined {
  return TWEAKCN_THEMES.find((theme) => theme.id === themeId);
}

/** Black or white text, whichever reads better on the given background (WCAG relative luminance). */
export function getContrastColor(hex: string): string {
  const safe = isHexColor(hex) ? hex : DEFAULT_PRIMARY_COLOR;
  const channels = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(safe.slice(start, start + 2), 16) / 255;
    return channel <= 0.039_28 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  return luminance > 0.4 ? '#1a1410' : '#ffffff';
}

const OKLCH = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)/;

function srgbToLinear(channel: number): number {
  return channel <= 0.040_45 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

/** Relative luminance of a #rrggbb or oklch() colour; null for anything else (var(), color-mix()…). */
export function relativeLuminance(value: string | undefined): number | null {
  if (!value) return null;
  const color = value.trim();
  if (isHexColor(color)) {
    const [r, g, b] = [1, 3, 5].map((start) =>
      srgbToLinear(Number.parseInt(color.slice(start, start + 2), 16) / 255)
    );
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const match = OKLCH.exec(color);
  if (!match) return null;
  const lightness = Number(match[1]) / (match[2] ? 100 : 1);
  const chroma = Number(match[3]);
  const hue = (Number(match[4]) * Math.PI) / 180;
  const a = chroma * Math.cos(hue);
  const b = chroma * Math.sin(hue);
  const l = (lightness + 0.396_337_777_4 * a + 0.215_803_757_3 * b) ** 3;
  const m = (lightness - 0.105_561_345_8 * a - 0.063_854_172_8 * b) ** 3;
  const s = (lightness - 0.089_484_177_5 * a - 1.291_485_548 * b) ** 3;
  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  const r = clamp(4.076_741_662_1 * l - 3.307_711_591_3 * m + 0.230_969_929_2 * s);
  const g = clamp(-1.268_438_004_6 * l + 2.609_757_401_1 * m - 0.341_319_396_5 * s);
  const blue = clamp(-0.004_196_086_3 * l - 0.703_418_614_7 * m + 1.707_614_701 * s);
  return 0.2126 * r + 0.7152 * g + 0.0722 * blue;
}

export function contrastRatio(a: string | undefined, b: string | undefined): number | null {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  if (la === null || lb === null) return null;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const MIN_CONTRAST = 4.5;

/** Background token → the text token drawn on it. Every pair must stay readable in every theme. */
const READABLE_PAIRS: [string, string][] = [
  ['primary', 'primary-foreground'],
  ['secondary', 'secondary-foreground'],
  ['accent', 'accent-foreground'],
  ['muted', 'muted-foreground'],
  ['card', 'card-foreground'],
  ['popover', 'popover-foreground'],
  ['destructive', 'destructive-foreground'],
  ['sidebar', 'sidebar-foreground'],
  ['sidebar-primary', 'sidebar-primary-foreground'],
  ['sidebar-accent', 'sidebar-accent-foreground'],
];

/**
 * Third-party palettes sometimes pair a tinted highlight with a text colour that is almost the same
 * (the selected sidebar tab turns unreadable). Replace any failing text colour with black or white.
 */
export function ensureReadable(tokens: ThemeTokens): ThemeTokens {
  const fixed = { ...tokens };
  for (const [background, foreground] of READABLE_PAIRS) {
    const ratio = contrastRatio(fixed[background], fixed[foreground]);
    if (ratio === null || ratio >= MIN_CONTRAST) continue;
    const black = '#111111';
    const white = '#ffffff';
    fixed[foreground] =
      (contrastRatio(fixed[background], black) ?? 0) >=
      (contrastRatio(fixed[background], white) ?? 0)
        ? black
        : white;
  }
  return fixed;
}

function declarations(tokens: ThemeTokens): string {
  return Object.entries(ensureReadable(tokens))
    .map(([name, value]) => `--${name}:${value};`)
    .join('');
}

function customTokens(primary: string, secondary: string, mode: 'light' | 'dark'): ThemeTokens {
  const primaryForeground = getContrastColor(primary);
  const base: ThemeTokens = {
    primary,
    'primary-foreground': primaryForeground,
    ring: primary,
    'chart-1': primary,
    'sidebar-primary': primary,
    'sidebar-primary-foreground': primaryForeground,
    'sidebar-ring': primary,
  };

  if (mode === 'light') {
    const secondaryForeground = getContrastColor(secondary);
    return {
      ...base,
      secondary,
      'secondary-foreground': secondaryForeground,
      muted: secondary,
      accent: secondary,
      'accent-foreground': secondaryForeground,
      'sidebar-accent': secondary,
      'sidebar-accent-foreground': secondaryForeground,
    };
  }

  // Dark mode: sink the secondary into the dark surface so it stays a subtle tint.
  const tinted = `color-mix(in oklab, ${secondary} 18%, var(--background))`;
  return {
    ...base,
    secondary: tinted,
    'secondary-foreground': 'var(--foreground)',
    muted: tinted,
    accent: tinted,
    'accent-foreground': 'var(--foreground)',
    'sidebar-accent': tinted,
    'sidebar-accent-foreground': 'var(--foreground)',
  };
}

export interface ThemeSelection {
  themeId: string;
  primaryColor: string;
  secondaryColor: string;
}

/**
 * CSS overriding the global tokens for one academy. Returns an empty string for the
 * platform default so nothing is injected. Only values from the bundled preset list or
 * validated hex colors ever reach the output.
 */
export function buildThemeCss({ themeId, primaryColor, secondaryColor }: ThemeSelection): string {
  if (themeId === CUSTOM_THEME_ID) {
    if (!isHexColor(primaryColor) || !isHexColor(secondaryColor)) return '';
    return `:root{${declarations(customTokens(primaryColor, secondaryColor, 'light'))}}html.dark{${declarations(customTokens(primaryColor, secondaryColor, 'dark'))}}`;
  }

  const preset = findPresetTheme(themeId);
  if (!preset) return '';
  return `:root{${declarations(preset.light)}--radius:${preset.radius};}html.dark{${declarations(preset.dark)}}`;
}
