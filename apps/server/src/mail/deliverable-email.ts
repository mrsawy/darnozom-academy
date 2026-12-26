/**
 * Domains reserved for documentation and testing (RFC 2606 / RFC 6761). Imported accounts use them as
 * placeholders, so mail to them can never arrive: sending wastes quota and hurts the sender's reputation.
 */
const RESERVED_DOMAINS = new Set(['example.com', 'example.net', 'example.org']);
const RESERVED_SUFFIXES = ['.example', '.test', '.invalid', '.localhost', '.local'];

export function isDeliverableEmail(email: string | null | undefined): email is string {
  if (!email) return false;
  const at = email.lastIndexOf('@');
  if (at <= 0 || at === email.length - 1) return false;
  const domain = email.slice(at + 1).trim().toLowerCase();
  if (!domain.includes('.')) return false;
  if (RESERVED_DOMAINS.has(domain)) return false;
  return !RESERVED_SUFFIXES.some((suffix) => domain.endsWith(suffix));
}
