import assert from 'node:assert/strict';
import test from 'node:test';
import {
  csvCell,
  MAX_PAYMENT_PROOF_BYTES,
  normalizeAmount,
  normalizePaymentMethod,
  normalizeTransactionReference,
  normalizeTransferTime,
  safeFileName,
  validatePaymentProof,
} from '../lib/manual-payment';
import { reviewManualPayment, type PaymentReviewClient } from '../lib/manual-payment-review';

const future = '2099-01-01T00:00:00.000Z';

class MockReviewClient implements PaymentReviewClient {
  readonly statements: string[] = [];
  failOn: string | null = null;
  seatCount = 2;
  booking = {
    booking_id: 'booking-id',
    booking_status: 'pending',
    booking_payment_status: 'pending',
    payment_expires_at: future,
    seat_numbers: ['A1', 'A2'],
    trip_id: 'trip-id',
    booking_amount: '12000.00',
    departure_time: future,
  };
  payment = {
    id: 'payment-id',
    booking_id: 'booking-id',
    payment_status: 'under_review',
    transaction_ref: 'TX-12345',
    amount: '12000.00',
    currency: 'MMK',
    manual_payment_method_id: 'method-id',
  };

  async query<Row = Record<string, unknown>>(text: string): Promise<{ rows: Row[]; rowCount?: number }> {
    this.statements.push(text);
    if (this.failOn && text.includes(this.failOn)) throw new Error('injected database error');
    let rows: unknown[] = [];
    if (text.includes('SELECT b.id AS booking_id')) rows = [this.booking];
    else if (text.includes('SELECT p.id, p.booking_id')) rows = [this.payment];
    else if (text.includes('SELECT id, payment_status FROM payments')) rows = [{ id: this.payment.id, payment_status: this.payment.payment_status }];
    else if (text.includes('SELECT id, seat_number')) rows = Array.from({ length: this.seatCount }, (_, index) => ({ id: `seat-${index}`, seat_number: `A${index + 1}` }));
    return {
      rows: rows as Row[],
      ...(text.includes('UPDATE seats') ? { rowCount: this.seatCount } : {}),
    };
  }
}

test('normalizes KPay and WavePay aliases while retaining the manual bank method', () => {
  assert.equal(normalizePaymentMethod('kbzpay'), 'kpay');
  assert.equal(normalizePaymentMethod('KPay'), 'kpay');
  assert.equal(normalizePaymentMethod('wave'), 'wavepay');
  assert.equal(normalizePaymentMethod('bank_transfer'), 'bank_transfer');
  assert.equal(normalizePaymentMethod('visa'), null);
});

test('validates transaction references and exact decimal amounts', () => {
  assert.equal(normalizeTransactionReference('  TX-2026/01  '), 'TX-2026/01');
  assert.equal(normalizeTransactionReference('a'), null);
  assert.equal(normalizeTransactionReference('TX\n123'), null);
  assert.equal(normalizeAmount('12000'), '12000.00');
  assert.equal(normalizeAmount('12000.5'), '12000.50');
  assert.equal(normalizeAmount('12000.501'), null);
  assert.equal(normalizeAmount('-1.00'), null);
});

test('requires a timestamp with timezone and rejects future transfers', () => {
  const now = Date.parse('2026-12-11T00:00:00.000Z');
  assert.equal(normalizeTransferTime('2026-12-10T12:00:00+06:30', now), '2026-12-10T05:30:00.000Z');
  assert.equal(normalizeTransferTime('2026-12-10 12:00:00', now), null);
  assert.equal(normalizeTransferTime('2026-12-12T00:00:00Z', now), null);
});

test('accepts only matching PNG, JPEG, or PDF signatures within the proof size limit', () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const pdf = new TextEncoder().encode('%PDF-1.7');
  assert.equal(validatePaymentProof('image/png', png), 'image/png');
  assert.equal(validatePaymentProof('application/pdf', pdf), 'application/pdf');
  assert.equal(validatePaymentProof('image/png', new TextEncoder().encode('<script>')), null);
  assert.equal(validatePaymentProof('image/jpeg', png), null);
  assert.equal(validatePaymentProof('image/png', new Uint8Array(MAX_PAYMENT_PROOF_BYTES + 1)), null);
});

test('sanitizes proof filenames and neutralizes spreadsheet formulas in CSV cells', () => {
  assert.equal(safeFileName('../../proof image.png'), 'proof_image.png');
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
});

test('atomically approves a pending payment only after locking and confirming its booked seats', async () => {
  const client = new MockReviewClient();
  const result = await reviewManualPayment(client, {
    paymentId: 'payment-id',
    reviewerId: 'admin-id',
    decision: 'approve',
    reason: null,
  });

  assert.deepEqual(result, { status: 200, body: { ok: true, paymentStatus: 'verified' } });
  assert.equal(client.statements[0], 'BEGIN');
  assert.ok(client.statements.some(statement => statement.includes('FOR UPDATE OF b, t')));
  assert.ok(client.statements.some(statement => statement.includes('FOR UPDATE') && statement.includes('FROM seats')));
  assert.ok(client.statements.some(statement => statement.includes("SET payment_status = 'verified'")));
  assert.ok(client.statements.some(statement => statement.includes("SET payment_status = 'paid', status = 'confirmed'")));
  assert.ok(client.statements.some(statement => statement.includes("VALUES ($1, $2, 'approved'")));
  assert.equal(client.statements.at(-1), 'COMMIT');
});

test('rejects with a required reason and records the rejection in one transaction', async () => {
  const client = new MockReviewClient();
  const missingReason = await reviewManualPayment(client, {
    paymentId: 'payment-id',
    reviewerId: 'admin-id',
    decision: 'reject',
    reason: null,
  });
  assert.equal(missingReason.status, 400);
  assert.equal(client.statements.length, 0);

  const result = await reviewManualPayment(client, {
    paymentId: 'payment-id',
    reviewerId: 'admin-id',
    decision: 'reject',
    reason: 'Transaction was not received.',
  });
  assert.deepEqual(result, { status: 200, body: { ok: true, paymentStatus: 'rejected' } });
  assert.ok(client.statements.some(statement => statement.includes("SET payment_status = 'rejected'")));
  assert.ok(client.statements.some(statement => statement.includes("VALUES ($1, $2, 'rejected'")));
  assert.equal(client.statements.at(-1), 'COMMIT');
});

test('rolls back approval when any reserved seat is missing', async () => {
  const client = new MockReviewClient();
  client.seatCount = 1;
  const result = await reviewManualPayment(client, {
    paymentId: 'payment-id',
    reviewerId: 'admin-id',
    decision: 'approve',
    reason: null,
  });

  assert.equal(result.status, 409);
  assert.equal(client.statements.at(-1), 'ROLLBACK');
  assert.equal(client.statements.some(statement => statement.includes("SET payment_status = 'verified'")), false);
});

test('expires overdue payments, releases seats, and prevents approval', async () => {
  const client = new MockReviewClient();
  client.booking.payment_expires_at = '2000-01-01T00:00:00.000Z';
  const result = await reviewManualPayment(client, {
    paymentId: 'payment-id',
    reviewerId: 'admin-id',
    decision: 'approve',
    reason: null,
  });

  assert.equal(result.status, 409);
  assert.ok(client.statements.some(statement => statement.includes("SET payment_status = 'expired'")));
  assert.ok(client.statements.some(statement => statement.includes("SET payment_status = 'failed', status = 'cancelled'")));
  assert.equal(client.statements.some(statement => statement.includes("SET payment_status = 'verified'")), false);
  assert.equal(client.statements.at(-1), 'COMMIT');
});

test('rejects approval if submitted amount differs from the booking total', async () => {
  const client = new MockReviewClient();
  client.payment.amount = '11999.99';
  const result = await reviewManualPayment(client, {
    paymentId: 'payment-id',
    reviewerId: 'admin-id',
    decision: 'approve',
    reason: null,
  });

  assert.equal(result.status, 409);
  assert.equal(client.statements.at(-1), 'ROLLBACK');
  assert.equal(client.statements.some(statement => statement.includes("SET payment_status = 'verified'")), false);
});

test('rolls back database failures rather than committing a partial review', async () => {
  const client = new MockReviewClient();
  client.failOn = "SET payment_status = 'verified'";
  await assert.rejects(
    reviewManualPayment(client, {
      paymentId: 'payment-id',
      reviewerId: 'admin-id',
      decision: 'approve',
      reason: null,
    }),
    /injected database error/,
  );
  assert.equal(client.statements.at(-1), 'ROLLBACK');
});
