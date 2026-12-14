/**
 * Linear-time replacements for regexes such as `/\/+$/` or `/^-+|-+$/g`, which
 * backtrack quadratically on long runs of the trimmed character.
 */

/** Removes every trailing occurrence of `char` (a single character). */
export function trimTrailingChar(value: string, char: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === char) end -= 1;
  return value.slice(0, end);
}

/** Removes every leading occurrence of `char` (a single character). */
export function trimLeadingChar(value: string, char: string): string {
  let start = 0;
  while (start < value.length && value[start] === char) start += 1;
  return value.slice(start);
}

/** Removes leading and trailing occurrences of `char` (a single character). */
export function trimChar(value: string, char: string): string {
  return trimLeadingChar(trimTrailingChar(value, char), char);
}

/** Removes a trailing `:<digits>` port, e.g. `example.com:443` -> `example.com`. */
export function stripPort(host: string): string {
  const idx = host.lastIndexOf(':');
  if (idx === -1 || idx === host.length - 1) return host;
  return /^\d+$/.test(host.slice(idx + 1)) ? host.slice(0, idx) : host;
}
