import { escapeRegex } from './approval.utils';

/** Arabic letters that people write interchangeably: a search for one finds the others. */
const ARABIC_VARIANTS: Record<string, string> = {
  ا: '[اأإآٱ]',
  أ: '[اأإآٱ]',
  إ: '[اأإآٱ]',
  آ: '[اأإآٱ]',
  ي: '[يى]',
  ى: '[يى]',
  ه: '[هة]',
  ة: '[هة]',
};

const MIN_TYPO_LENGTH = 4;
const MAX_TYPO_LENGTH = 20;

const fragment = (char: string) => ARABIC_VARIANTS[char] ?? escapeRegex(char);

/**
 * A regex source that matches the word or the word with one typo: a wrong letter, a missing letter,
 * an extra letter or two swapped neighbours. Words under 4 letters stay exact, so short searches do not
 * return noise. The regex is meant to be used unanchored and case-insensitive.
 */
export function typoTolerantPattern(word: string): string {
  const chars = [...word];
  const exact = chars.map(fragment).join('');
  if (chars.length < MIN_TYPO_LENGTH || chars.length > MAX_TYPO_LENGTH) return exact;
  const parts = chars.map(fragment);
  const variants = new Set<string>([exact]);
  for (let i = 0; i < parts.length; i++) {
    variants.add(parts.map((p, index) => (index === i ? '.' : p)).join('')); // a wrong letter
    variants.add(parts.filter((_, index) => index !== i).join('')); // an extra letter was typed
    if (i > 0) variants.add([...parts.slice(0, i), '.', ...parts.slice(i)].join('')); // a letter is missing
    if (i < parts.length - 1) {
      const swapped = [...parts];
      [swapped[i], swapped[i + 1]] = [swapped[i + 1], swapped[i]];
      variants.add(swapped.join('')); // two neighbours swapped
    }
  }
  return `(?:${[...variants].join('|')})`;
}

type Condition = Record<string, { $regex: string; $options: 'i' }>;

/**
 * Mongo conditions for a free-text search: the text is split into words and each word has to match (with
 * one typo allowed) at least one of the fields. With `phoneFields`, a number typed with spaces or dashes
 * also matches the stored digits. Returns null when there is nothing to search for.
 */
export function buildTextSearch(
  text: string | undefined | null,
  fields: readonly string[],
  phoneFields: readonly string[] = []
): { $and: { $or: Condition[] }[] } | null {
  const words = (text ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0 || fields.length + phoneFields.length === 0) return null;
  return {
    $and: words.map((word) => {
      const $or: Condition[] = fields.map((field) => ({ [field]: { $regex: typoTolerantPattern(word), $options: 'i' as const } }));
      const digits = word.replaceAll(/\D/g, '');
      if (digits.length >= 3) {
        for (const field of phoneFields) $or.push({ [field]: { $regex: escapeRegex(digits), $options: 'i' as const } });
      }
      return { $or };
    }),
  };
}

/** The same matching in memory, for lists that are already loaded. */
export function matchesText(text: string | undefined | null, value: string): boolean {
  const words = (text ?? '').trim().split(/\s+/).filter(Boolean);
  return words.every((word) => new RegExp(typoTolerantPattern(word), 'i').test(value));
}
