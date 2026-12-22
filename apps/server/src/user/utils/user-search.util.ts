import { escapeRegex } from '../../utils/approval.utils';

const FIELDS = ['firstName', 'lastName', 'username', 'email', 'phone'] as const;

/**
 * Mongo conditions for a free-text people search. The text is split on spaces and every word has to match
 * the name, username, email or phone of the same user, so "ahmed youssef" finds a user whose first and last
 * name are stored apart, and a pasted phone number matches however it is spaced or dashed.
 * Returns null for an empty text.
 */
export function buildUserSearch(text: string | undefined | null): { $and: Record<string, unknown>[] } | null {
  const words = (text ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  return {
    $and: words.map((word) => {
      const patterns = [escapeRegex(word)];
      // "0100-123 4567" / "+20 100 ..." → also try the digits alone, since phones are stored unspaced.
      const digits = word.replaceAll(/\D/g, '');
      if (digits.length >= 3 && digits !== word) patterns.push(digits);
      return { $or: FIELDS.flatMap((field) => patterns.map((pattern) => ({ [field]: { $regex: pattern, $options: 'i' } }))) };
    }),
  };
}
