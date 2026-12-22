import { buildTextSearch } from '../../utils/text-search';

const FIELDS = ['firstName', 'lastName', 'username', 'email'] as const;

/**
 * Mongo conditions for a free-text people search: every word has to match the name, username or email of
 * the same user (one typo allowed), or the phone number by its digits. Returns null for an empty text.
 */
export function buildUserSearch(text: string | undefined | null) {
  return buildTextSearch(text, FIELDS, ['phone']);
}
