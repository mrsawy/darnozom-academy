import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Paymob "Transaction processed callback" HMAC.
 * Docs: concatenate these fields (values as strings, in this exact lexicographic order)
 * and compute HMAC-SHA512 with the merchant HMAC secret. Paymob sends it as the `hmac` query param.
 */
const HMAC_FIELD_PATHS = [
  'amount_cents',
  'created_at',
  'currency',
  'error_occured',
  'has_parent_transaction',
  'id',
  'integration_id',
  'is_3d_secure',
  'is_auth',
  'is_capture',
  'is_refunded',
  'is_standalone_payment',
  'is_voided',
  'order.id',
  'owner',
  'pending',
  'source_data.pan',
  'source_data.sub_type',
  'source_data.type',
  'success',
] as const;

function readPath(obj: unknown, path: string): string {
  let current: unknown = obj;
  for (const key of path.split('.')) {
    if (current == null || typeof current !== 'object') return '';
    current = (current as Record<string, unknown>)[key];
  }
  return current == null ? '' : String(current);
}

export function computePaymobHmac(obj: unknown, secret: string): string {
  const message = HMAC_FIELD_PATHS.map((path) => readPath(obj, path)).join('');
  return createHmac('sha512', secret).update(message).digest('hex');
}

/** Constant-time check. Fails closed when the secret or signature is missing. */
export function verifyPaymobHmac(obj: unknown, signature: string | undefined, secret: string | undefined): boolean {
  if (!secret || !signature || !obj) return false;
  const expected = Buffer.from(computePaymobHmac(obj, secret), 'utf8');
  const received = Buffer.from(signature.toLowerCase(), 'utf8');
  return expected.length === received.length && timingSafeEqual(expected, received);
}
