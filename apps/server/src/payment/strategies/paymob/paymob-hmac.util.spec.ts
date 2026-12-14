import { createHmac } from 'node:crypto';
import { computePaymobHmac, verifyPaymobHmac } from './paymob-hmac.util';

const obj = {
  amount_cents: 10_000,
  created_at: '2026-11-25T10:00:00.000000',
  currency: 'EGP',
  error_occured: false,
  has_parent_transaction: false,
  id: 123_456,
  integration_id: 5_228_793,
  is_3d_secure: true,
  is_auth: false,
  is_capture: false,
  is_refunded: false,
  is_standalone_payment: true,
  is_voided: false,
  order: { id: 987 },
  owner: 55,
  pending: false,
  source_data: { pan: '2346', sub_type: 'MasterCard', type: 'card' },
  success: true,
};
const secret = 'test-secret';

describe('paymob hmac', () => {
  it('concatenates fields in Paymob order and signs with SHA-512', () => {
    const message =
      '10000' +
      '2026-11-25T10:00:00.000000' +
      'EGP' +
      'false' +
      'false' +
      '123456' +
      '5228793' +
      'true' +
      'false' +
      'false' +
      'false' +
      'true' +
      'false' +
      '987' +
      '55' +
      'false' +
      '2346' +
      'MasterCard' +
      'card' +
      'true';
    expect(computePaymobHmac(obj, secret)).toBe(createHmac('sha512', secret).update(message).digest('hex'));
  });

  it('accepts a valid signature', () => {
    expect(verifyPaymobHmac(obj, computePaymobHmac(obj, secret), secret)).toBe(true);
  });

  it('rejects tampered payloads', () => {
    const sig = computePaymobHmac(obj, secret);
    expect(verifyPaymobHmac({ ...obj, amount_cents: 1 }, sig, secret)).toBe(false);
  });

  it('fails closed when signature or secret is missing', () => {
    expect(verifyPaymobHmac(obj, undefined, secret)).toBe(false);
    expect(verifyPaymobHmac(obj, computePaymobHmac(obj, secret), undefined as never)).toBe(false);
    expect(verifyPaymobHmac(undefined, 'abc', secret)).toBe(false);
  });
});
