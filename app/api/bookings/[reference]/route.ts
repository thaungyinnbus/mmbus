import { NextRequest, NextResponse } from 'next/server';
import { isDatabaseConfigured, pool } from '@/lib/db';

export async function GET(request: NextRequest, { params }: { params: { reference: string } }) {
  if (!isDatabaseConfigured()) return NextResponse.json({ error: 'DATABASE_URL is not configured.' }, { status: 503 });
  const phone = (request.headers.get('x-booking-phone') || '').replace(/[\s-]/g, '');
  if (!/^[0-9]{7,15}$/.test(phone)) {
    return NextResponse.json({ error: 'Booking not found or phone verification failed.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }

  try {
    const { rows } = await pool.query(
      `SELECT b.id, b.booking_reference, b.trip_id, b.passenger_name, b.passenger_phone, b.passenger_email, b.seat_numbers,
              b.total_amount, b.payment_method, b.payment_status, b.is_foreigner, b.notes, b.booked_at, b.created_at
       FROM bookings b
       WHERE b.booking_reference = $1 AND (
         regexp_replace(b.passenger_phone, '[[:space:]-]', '', 'g') = $2 OR EXISTS (
           SELECT 1 FROM passengers p WHERE p.booking_id = b.id AND regexp_replace(p.phone_number, '[[:space:]-]', '', 'g') = $2
         )
       ) LIMIT 1`, [params.reference.toUpperCase(), phone],
    );
    if (!rows[0]) return NextResponse.json({ error: 'Booking not found or phone verification failed.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    const { rows: trips } = await pool.query(
      `SELECT t.*, to_jsonb(o) AS operators, to_jsonb(b) AS buses,
              jsonb_build_object('id', r.id, 'from_city_id', r.from_city_id, 'to_city_id', r.to_city_id,
                'from_city', to_jsonb(fc), 'to_city', to_jsonb(tc)) AS routes
       FROM trips t JOIN operators o ON o.id = t.operator_id JOIN buses b ON b.id = t.bus_id
       JOIN routes r ON r.id = t.route_id JOIN cities fc ON fc.id = r.from_city_id JOIN cities tc ON tc.id = r.to_city_id
       WHERE t.id = $1 LIMIT 1`, [rows[0].trip_id],
    );
    return NextResponse.json({ booking: rows[0], trip: trips[0] ?? null }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Database request failed.' }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
  }
}
