BEGIN;

CREATE TABLE IF NOT EXISTS manual_payment_methods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  method_key text NOT NULL UNIQUE CHECK (method_key IN ('kpay', 'wavepay', 'bank_transfer')),
  display_name text NOT NULL,
  merchant_account_name text,
  merchant_account_number text,
  qr_image_url text,
  instructions text,
  is_enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    NOT is_enabled OR (
      nullif(btrim(merchant_account_name), '') IS NOT NULL
      AND nullif(btrim(merchant_account_number), '') IS NOT NULL
    )
  )
);

INSERT INTO manual_payment_methods (method_key, display_name) VALUES
  ('kpay', 'KPay'),
  ('wavepay', 'WavePay'),
  ('bank_transfer', 'Bank Transfer')
ON CONFLICT (method_key) DO NOTHING;

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS payment_expires_at timestamptz;

UPDATE bookings
SET payment_expires_at = created_at + interval '30 minutes'
WHERE payment_expires_at IS NULL;

ALTER TABLE bookings
  ALTER COLUMN payment_expires_at SET DEFAULT now() + interval '30 minutes',
  ALTER COLUMN payment_expires_at SET NOT NULL;

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS manual_payment_method_id uuid REFERENCES manual_payment_methods(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS amount numeric(14,2) CHECK (amount IS NULL OR amount >= 0),
  ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'MMK',
  ADD COLUMN IF NOT EXISTS transfer_at timestamptz,
  ADD COLUMN IF NOT EXISTS merchant_account_name text,
  ADD COLUMN IF NOT EXISTS merchant_account_number text;

ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_payment_status_check;
ALTER TABLE payments
  ADD CONSTRAINT payments_payment_status_check
  CHECK (payment_status IN ('pending', 'under_review', 'verified', 'rejected', 'expired'));

ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_manual_currency_check;
ALTER TABLE payments
  ADD CONSTRAINT payments_manual_currency_check CHECK (currency = 'MMK');

ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_manual_submission_check;
ALTER TABLE payments
  ADD CONSTRAINT payments_manual_submission_check
  CHECK (
    payment_status <> 'under_review'
    OR (
      manual_payment_method_id IS NOT NULL
      AND amount IS NOT NULL
      AND transaction_ref IS NOT NULL
      AND btrim(transaction_ref) <> ''
      AND currency = 'MMK'
    )
  );

CREATE TABLE IF NOT EXISTS payment_proofs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL UNIQUE REFERENCES payments(id) ON DELETE RESTRICT,
  file_name text NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN ('image/png', 'image/jpeg', 'application/pdf')),
  file_size integer NOT NULL CHECK (file_size > 0 AND file_size <= 5242880),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  content bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payment_review_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
  actor_user_id uuid REFERENCES app_users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('submitted', 'approved', 'rejected', 'expired')),
  from_status text,
  to_status text NOT NULL CHECK (to_status IN ('pending', 'under_review', 'verified', 'rejected', 'expired')),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS payments_status_created_idx ON payments(payment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS payment_review_history_payment_created_idx ON payment_review_history(payment_id, created_at DESC);
CREATE INDEX IF NOT EXISTS bookings_payment_expires_idx ON bookings(payment_expires_at) WHERE status = 'pending';
CREATE UNIQUE INDEX IF NOT EXISTS payments_manual_transaction_ref_unique_idx
  ON payments (manual_payment_method_id, lower(btrim(transaction_ref)))
  WHERE manual_payment_method_id IS NOT NULL AND transaction_ref IS NOT NULL AND btrim(transaction_ref) <> '';
CREATE UNIQUE INDEX IF NOT EXISTS payments_one_manual_verification_per_booking_idx
  ON payments (booking_id)
  WHERE payment_status = 'verified' AND manual_payment_method_id IS NOT NULL;

CREATE OR REPLACE FUNCTION expire_pending_manual_payments(p_trip_id uuid DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
  booking_row record;
  payment_row record;
  released_seats integer;
  expired_bookings integer := 0;
BEGIN
  FOR booking_row IN
    SELECT b.id, b.trip_id, b.seat_numbers
    FROM bookings b
    JOIN trips t ON t.id = b.trip_id
    WHERE b.status = 'pending'
      AND b.payment_status IN ('pending', 'failed')
      AND (b.payment_expires_at <= now() OR t.departure_time <= now())
      AND (p_trip_id IS NULL OR b.trip_id = p_trip_id)
    ORDER BY b.payment_expires_at, b.id
    FOR UPDATE OF b SKIP LOCKED
  LOOP
    FOR payment_row IN
      SELECT id, payment_status
      FROM payments
      WHERE booking_id = booking_row.id AND payment_status IN ('pending', 'under_review')
      FOR UPDATE
    LOOP
      UPDATE payments SET payment_status = 'expired' WHERE id = payment_row.id;
      INSERT INTO payment_review_history (payment_id, action, from_status, to_status, reason)
      VALUES (payment_row.id, 'expired', payment_row.payment_status, 'expired', 'Payment window expired.');
    END LOOP;

    UPDATE seats
    SET status = 'available'
    WHERE trip_id = booking_row.trip_id
      AND seat_number = ANY(booking_row.seat_numbers)
      AND status = 'booked';
    GET DIAGNOSTICS released_seats = ROW_COUNT;

    UPDATE trips
    SET available_seats = LEAST(
      available_seats + released_seats,
      (SELECT count(*)::integer FROM seats WHERE trip_id = booking_row.trip_id)
    )
    WHERE id = booking_row.trip_id;

    UPDATE bookings
    SET payment_status = 'failed', status = 'cancelled'
    WHERE id = booking_row.id;

    expired_bookings := expired_bookings + 1;
  END LOOP;

  RETURN expired_bookings;
END;
$$;

CREATE OR REPLACE FUNCTION prevent_payment_review_history_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Payment review history is append-only.';
END;
$$;

DROP TRIGGER IF EXISTS payment_review_history_immutable ON payment_review_history;
CREATE TRIGGER payment_review_history_immutable
  BEFORE UPDATE OR DELETE ON payment_review_history
  FOR EACH ROW EXECUTE FUNCTION prevent_payment_review_history_mutation();

ALTER TABLE manual_payment_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_review_history ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON manual_payment_methods, payment_proofs, payment_review_history FROM PUBLIC;
REVOKE ALL ON FUNCTION expire_pending_manual_payments(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION prevent_payment_review_history_mutation() FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON manual_payment_methods, payment_proofs, payment_review_history FROM anon';
    EXECUTE 'REVOKE ALL ON FUNCTION expire_pending_manual_payments(uuid) FROM anon';
    EXECUTE 'REVOKE ALL ON FUNCTION prevent_payment_review_history_mutation() FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON manual_payment_methods, payment_proofs, payment_review_history FROM authenticated';
    EXECUTE 'REVOKE ALL ON FUNCTION expire_pending_manual_payments(uuid) FROM authenticated';
    EXECUTE 'REVOKE ALL ON FUNCTION prevent_payment_review_history_mutation() FROM authenticated';
  END IF;
END;
$$;

COMMIT;
