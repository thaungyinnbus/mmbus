import { createHash } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { isDatabaseConfigured, pool } from '@/lib/db';
import {
  MAX_PAYMENT_PROOF_BYTES,
  normalizeAmount,
  normalizePaymentMethod,
  normalizeTransactionReference,
  normalizeTransferTime,
  PAYMENT_CURRENCY,
  safeFileName,
  validatePaymentProof,
} from '@/lib/manual-payment';

type Submission = {
  paymentMethod: unknown;
  transactionRef: unknown;
  amount: unknown;
  currency: unknown;
  transferAt: unknown;
  proof: File | null;
  multipart: boolean;
};

async function readSubmission(request: NextRequest): Promise<Submission | null> {
  const contentType = request.headers.get('content-type')?.toLowerCase() || '';
  if (contentType.includes('multipart/form-data')) {
    const rawLength = request.headers.get('content-length');
    if (!rawLength || !/^\d+$/.test(rawLength)) return null;
    const declaredLength = Number(rawLength);
    if (declaredLength > MAX_PAYMENT_PROOF_BYTES + 128 * 1024) return null;
    try {
      const form = await request.formData();
      const file = form.get('proof');
      return {
        paymentMethod: form.get('paymentMethod'),
        transactionRef: form.get('transactionRef'),
        amount: form.get('amount'),
        currency: form.get('currency'),
        transferAt: form.get('transferAt'),
        proof: file && typeof file !== 'string' ? file : null,
        multipart: true,
      };
    } catch {
      return null;
    }
  }

  try {
    const body = await request.json();
    return {
      paymentMethod: body?.paymentMethod,
      transactionRef: body?.transactionRef,
      amount: body?.amount,
      currency: body?.currency,
      transferAt: body?.transferAt,
      proof: null,
      multipart: false,
    };
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest, { params }: { params: { reference: string } }) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'DATABASE_URL is not configured.' }, { status: 503 });
  }

  const reference = params.reference.trim().toUpperCase();
  const phone = (request.headers.get('x-booking-phone') || '').replace(/[\s-]/g, '');
  if (!/^MMB-[A-F0-9]{32}$/.test(reference) || !/^[0-9]{7,15}$/.test(phone)) {
    return NextResponse.json({ error: 'Booking verification failed.' }, { status: 404 });
  }

  const submission = await readSubmission(request);
  if (!submission) return NextResponse.json({ error: 'Invalid or oversized payment submission.' }, { status: 400 });

  const method = normalizePaymentMethod(submission.paymentMethod);
  const transactionRef = normalizeTransactionReference(submission.transactionRef);
  if (!method || !transactionRef) {
    return NextResponse.json({ error: 'Choose a supported method and enter a valid transaction reference.' }, { status: 400 });
  }
  if (submission.currency != null && submission.currency !== PAYMENT_CURRENCY) {
    return NextResponse.json({ error: 'Payments must be submitted in MMK.' }, { status: 400 });
  }
  if (submission.multipart && (!submission.amount || !submission.transferAt || !submission.proof)) {
    return NextResponse.json({ error: 'Amount, transfer date, and proof are required for multipart submissions.' }, { status: 400 });
  }

  let transferAt: string | null = null;
  if (submission.transferAt != null) {
    transferAt = normalizeTransferTime(submission.transferAt);
    if (!transferAt) return NextResponse.json({ error: 'Enter a valid transfer date and time.' }, { status: 400 });
  }

  let proofBytes: Buffer | null = null;
  let proofMimeType: string | null = null;
  let proofName: string | null = null;
  if (submission.proof) {
    if (submission.proof.size > MAX_PAYMENT_PROOF_BYTES) {
      return NextResponse.json({ error: 'Payment proof must be 5 MB or smaller.' }, { status: 413 });
    }
    try {
      proofBytes = Buffer.from(await submission.proof.arrayBuffer());
    } catch {
      return NextResponse.json({ error: 'Unable to read the submitted payment proof.' }, { status: 400 });
    }
    proofMimeType = validatePaymentProof(submission.proof.type, proofBytes);
    if (!proofMimeType) {
      return NextResponse.json({ error: 'Proof must be a valid PNG, JPEG, or PDF file.' }, { status: 400 });
    }
    proofName = safeFileName(submission.proof.name);
  }

  const submittedAmount = submission.amount == null ? null : normalizeAmount(submission.amount);
  if (submission.amount != null && !submittedAmount) {
    return NextResponse.json({ error: 'Enter a valid payment amount.' }, { status: 400 });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT expire_pending_manual_payments()');

    const { rows: bookings } = await client.query(
      `SELECT b.id, b.total_amount::text AS total_amount, b.status, b.payment_status,
              b.payment_expires_at, t.departure_time
       FROM bookings b
       JOIN trips t ON t.id = b.trip_id
       WHERE b.booking_reference = $1
         AND regexp_replace(b.passenger_phone, '[[:space:]-]', '', 'g') = $2
       FOR UPDATE OF b, t`,
      [reference, phone],
    );
    const booking = bookings[0];
    if (!booking) {
      await client.query('ROLLBACK');
      return NextResponse.json({ error: 'Booking not found or phone verification failed.' }, { status: 404 });
    }
    if (booking.status === 'cancelled' || new Date(booking.payment_expires_at) <= new Date() || new Date(booking.departure_time) <= new Date()) {
      await client.query('COMMIT');
      return NextResponse.json({ error: 'The booking payment window has expired.' }, { status: 410 });
    }
    if (!['pending', 'failed'].includes(booking.payment_status)) {
      await client.query('ROLLBACK');
      return NextResponse.json({ error: 'This booking cannot accept another payment submission.' }, { status: 409 });
    }

    const amount = submittedAmount ?? normalizeAmount(booking.total_amount);
    if (!amount || amount !== normalizeAmount(booking.total_amount)) {
      await client.query('ROLLBACK');
      return NextResponse.json({ error: 'Payment amount must exactly match the booking total.' }, { status: 400 });
    }

    const { rows: methods } = await client.query(
      `SELECT id, merchant_account_name, merchant_account_number
       FROM manual_payment_methods
       WHERE method_key = $1 AND is_enabled
         AND nullif(btrim(merchant_account_name), '') IS NOT NULL
         AND nullif(btrim(merchant_account_number), '') IS NOT NULL
       FOR SHARE`,
      [method],
    );
    if (!methods[0]) {
      await client.query('ROLLBACK');
      return NextResponse.json({ error: 'This payment method is not currently available.' }, { status: 400 });
    }

    const { rows: pendingPayments } = await client.query(
      `SELECT id, transaction_ref FROM payments
       WHERE booking_id = $1 AND payment_status IN ('pending', 'under_review')
       ORDER BY created_at DESC, id DESC LIMIT 1 FOR UPDATE`,
      [booking.id],
    );
    if (pendingPayments[0]?.transaction_ref) {
      await client.query('ROLLBACK');
      return NextResponse.json({ error: 'A payment submission is already awaiting review.' }, { status: 409 });
    }

    let paymentId: string;
    let fromStatus: string | null = null;
    if (pendingPayments[0]) {
      paymentId = pendingPayments[0].id;
      fromStatus = 'pending';
      await client.query(
        `UPDATE payments
         SET payment_method = $1, manual_payment_method_id = $2, transaction_ref = $3,
             payment_status = 'under_review', amount = $4, currency = $5, transfer_at = $6,
             merchant_account_name = $7, merchant_account_number = $8
         WHERE id = $9`,
        [
          method, methods[0].id, transactionRef, amount, PAYMENT_CURRENCY, transferAt,
          methods[0].merchant_account_name, methods[0].merchant_account_number, paymentId,
        ],
      );
    } else {
      const { rows } = await client.query(
        `INSERT INTO payments
           (booking_id, payment_method, manual_payment_method_id, transaction_ref, payment_status,
            amount, currency, transfer_at, merchant_account_name, merchant_account_number)
         VALUES ($1, $2, $3, $4, 'under_review', $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          booking.id, method, methods[0].id, transactionRef, amount, PAYMENT_CURRENCY, transferAt,
          methods[0].merchant_account_name, methods[0].merchant_account_number,
        ],
      );
      paymentId = rows[0].id;
    }

    if (proofBytes && proofMimeType && proofName) {
      await client.query(
        `INSERT INTO payment_proofs (payment_id, file_name, mime_type, file_size, sha256, content)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          paymentId, proofName, proofMimeType, proofBytes.length,
          createHash('sha256').update(proofBytes).digest('hex'), proofBytes,
        ],
      );
    }

    await client.query(
      `INSERT INTO payment_review_history (payment_id, action, from_status, to_status)
       VALUES ($1, 'submitted', $2, 'under_review')`,
      [paymentId, fromStatus],
    );
    await client.query(
      `UPDATE bookings
       SET payment_method = $1, payment_reference = $2, payment_status = 'pending'
       WHERE id = $3`,
      [method, transactionRef, booking.id],
    );
    await client.query('COMMIT');
    return NextResponse.json({
      ok: true,
      paymentId,
      paymentStatus: 'under_review',
      message: 'Payment details submitted for manual review.',
    }, { status: 202 });
  } catch (error) {
    await client.query('ROLLBACK');
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
      return NextResponse.json({ error: 'This transaction reference has already been submitted for this method.' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Unable to submit payment for review.' }, { status: 500 });
  } finally {
    client.release();
  }
}
