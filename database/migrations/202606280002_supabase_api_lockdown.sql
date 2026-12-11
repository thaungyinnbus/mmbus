BEGIN;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'roles', 'app_users', 'user_profiles', 'user_sessions', 'cities', 'operators', 'buses',
    'routes', 'trips', 'seats', 'seat_locks', 'agents', 'operator_users', 'agent_users',
    'wallets', 'bookings', 'wallet_transactions', 'payment_gateways', 'commission_rules',
    'commission_payouts', 'refund_requests', 'audit_logs', 'admin_actions', 'cms_pages',
    'cms_settings', 'notification_templates', 'notifications', 'passengers', 'payments'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM anon, authenticated', table_name);
  END LOOP;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.clean_expired_locks() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.generate_trip_seats(uuid, integer, numeric) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.create_guest_booking(uuid, text, text[], text, text, text, text, boolean, text) FROM PUBLIC, anon, authenticated;

COMMIT;
