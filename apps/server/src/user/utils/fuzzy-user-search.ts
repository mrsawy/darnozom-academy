import { FilterQuery, Model, Types } from 'mongoose';

export interface SearchableUser {
  _id: Types.ObjectId;
  firstName?: string;
  lastName?: string;
  username?: string;
  email?: string;
  phone?: string;
}

const MAX_CANDIDATES = 5000;

/** Lower case, no accents or Arabic marks, and the Arabic letter variants folded (أ إ آ → ا, ى → ي, ة → ه). */
export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFKD')
    .replaceAll(/[\u0300-\u036F\u064B-\u065F\u0670\u0640]/g, '')
    .toLowerCase()
    .replaceAll(/[أإآٱ]/g, 'ا')
    .replaceAll('ى', 'ي')
    .replaceAll('ة', 'ه');
}

/** Edits (insert, delete, replace, swap of neighbours) between two words; gives up early past `limit`. */
export function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  let beforePrevious: number[] = [];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, beforePrevious[j - 2] + 1);
      row.push(value);
    }
    if (Math.min(...row) > limit) return limit + 1;
    beforePrevious = previous;
    previous = row;
  }
  return previous[b.length];
}

/** How many typos a word of this length may have. */
const allowedTypos = (length: number) => (length <= 3 ? 0 : length <= 6 ? 1 : 2);

/** Distance of one query word to a user: 0 for a plain substring hit, else its typos; null when it does not match. */
function wordDistance(word: string, tokens: string[], joined: string, phoneDigits: string): number | null {
  if (joined.includes(word)) return 0;
  const digits = word.replaceAll(/\D/g, '');
  if (digits.length >= 3 && digits === word && phoneDigits.includes(digits)) return 0;
  const limit = allowedTypos(word.length);
  if (limit === 0) return null;
  let best = limit + 1;
  for (const token of tokens) {
    // Typing is often unfinished, so also compare with the beginning of a longer token.
    best = Math.min(best, editDistance(word, token, limit), editDistance(word, token.slice(0, word.length), limit));
  }
  return best <= limit ? best : null;
}

/** null when some word of the query matches nothing about the user; else a score, lower is better. */
export function fuzzyScore(query: string, user: SearchableUser): number | null {
  const words = normalizeSearchText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const email = normalizeSearchText(user.email ?? '');
  const texts = [user.firstName, user.lastName, user.username, email].map((v) => normalizeSearchText(v ?? ''));
  const tokens = texts.flatMap((t) => t.split(/[^\p{L}\p{N}]+/u)).filter(Boolean);
  const joined = [...texts, email].join(' ');
  const phoneDigits = (user.phone ?? '').replaceAll(/\D/g, '');
  let total = 0;
  for (const word of words) {
    const distance = wordDistance(word, tokens, joined, phoneDigits);
    if (distance === null) return null;
    total += distance;
  }
  return total;
}

/**
 * Ids of the users (among those matching `base`) that match the text, typos allowed, best first.
 * `base` always scopes the scan to an organization and role, so it stays small.
 */
export async function fuzzyUserIds(userModel: Model<any>, base: FilterQuery<any>, text: string, limit = 200): Promise<Types.ObjectId[]> {
  const users = await userModel
    .find(base)
    .select('_id firstName lastName username email phone')
    .limit(MAX_CANDIDATES)
    .lean<SearchableUser[]>()
    .exec();
  return users
    .map((user) => ({ id: user._id, score: fuzzyScore(text, user) }))
    .filter((hit): hit is { id: Types.ObjectId; score: number } => hit.score !== null)
    .toSorted((a, b) => a.score - b.score)
    .slice(0, limit)
    .map((hit) => hit.id);
}
