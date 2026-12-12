import { NextRequest, NextResponse } from 'next/server';
import { metric } from '@vercel/functions';
import { isDatabaseConfigured, pool } from '@/lib/db';
import { adaptBusApiTrips } from '@/lib/live-trip-adapter';

const BUSAPI_BASE_URL = process.env.BUSAPI_BASE_URL || 'https://busapi-eight.vercel.app';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const maxDuration = 30;

export async function GET(request: NextRequest) {
  const search = request.nextUrl.searchParams;
  const from = search.get('from')?.trim() || '';
  const to = search.get('to')?.trim() || '';
  const date = search.get('date') || '';
  const seats = Number(search.get('seats') || '1');
  const foreignerParam = search.get('foreigner') || 'false';
  const vehicleTypeParam = search.get('vehicleType') || 'express';
  const vehicleType = vehicleTypeParam === 'small' ? 'small' : 'express';
  const parsedDate = new Date(`${date}T00:00:00.000Z`);

  if (
    !from ||
    !to ||
    from.length > 100 ||
    to.length > 100 ||
    from === to ||
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== date ||
    !Number.isInteger(seats) ||
    seats < 1 ||
    seats > 8 ||
    !['true', 'false'].includes(foreignerParam) ||
    !['express', 'small'].includes(vehicleTypeParam)
  ) {
    return NextResponse.json({ error: 'Invalid trip search parameters.' }, { status: 400 });
  }

  const startedAt = performance.now();
  let outcome: 'success' | 'error' = 'error';
  try {
    const sourceUrl = new URL('/api/trips', BUSAPI_BASE_URL);
    sourceUrl.searchParams.set('from_city', from);
    sourceUrl.searchParams.set('to_city', to);
    sourceUrl.searchParams.set('date', date);
    sourceUrl.searchParams.set('seats', String(seats));
    sourceUrl.searchParams.set('foreigner', foreignerParam);
    sourceUrl.searchParams.set('vehicle_type', vehicleType);

    const response = await fetch(sourceUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(27_000),
      cache: 'no-store',
    });

    if (!response.ok) {
      console.error('Busapi returned an unsuccessful response.', response.status);
      return NextResponse.json({ error: 'Live trip data is temporarily unavailable.' }, { status: 502 });
    }

    const result: unknown = await response.json();
    const trips = adaptBusApiTrips(result, from, to, vehicleType);
    if (!trips) {
      console.error('Busapi returned an unexpected trip response.');
      return NextResponse.json({ error: 'Live trip data is temporarily unavailable.' }, { status: 502 });
    }

    let localTrips = new Map<string, { id: string; availableSeats: number }>();
    let bookingUnavailableMessage = 'This trip has not been synced to local inventory.';
    if (!isDatabaseConfigured()) {
      bookingUnavailableMessage = 'Local booking is unavailable because the database is not configured.';
    } else {
      const providerTripIds = Array.from(new Set(
        trips.flatMap((trip) => trip.providerTripId ? [trip.providerTripId] : []),
      ));

      if (providerTripIds.length > 0) {
        try {
          const { rows } = await pool.query<{
            id: string;
            provider_trip_id: string;
            available_seats: number;
          }>(
            `SELECT t.id, t.provider_trip_id,
                    (SELECT count(*)::int
                     FROM seats s
                     WHERE s.trip_id = t.id AND s.status = 'available') AS available_seats
             FROM trips t
             WHERE t.provider_trip_id = ANY($1::text[])
               AND t.status = 'scheduled'
               AND (t.departure_time AT TIME ZONE 'Asia/Yangon')::date = $2::date`,
            [providerTripIds, date],
          );
          localTrips = new Map(
            rows.map((trip) => [
              trip.provider_trip_id,
              { id: trip.id, availableSeats: trip.available_seats },
            ]),
          );
        } catch (error) {
          console.error('Failed to match live trips to local booking inventory.', error);
          bookingUnavailableMessage = 'Local booking inventory could not be checked.';
        }
      }
    }

    const tripsWithLocalBooking = trips.map((trip) => {
      const localTrip = trip.providerTripId ? localTrips.get(trip.providerTripId) : undefined;
      const bookingUrl = localTrip && localTrip.availableSeats >= seats
        ? `/trip/${encodeURIComponent(localTrip.id)}?seats=${seats}&foreigner=${foreignerParam}`
        : null;

      return {
        ...trip,
        bookingUrl,
        bookingMessage: bookingUrl
          ? null
          : localTrip
            ? 'Not enough locally available seats for this trip.'
            : bookingUnavailableMessage,
      };
    });

    outcome = 'success';
    return NextResponse.json(
      { source: 'MMBusTicket', trips: tripsWithLocalBooking },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } },
    );
  } catch (error) {
    console.error('Failed to retrieve live trips from Busapi.', error);
    return NextResponse.json({ error: 'Live trip data is temporarily unavailable.' }, { status: 502 });
  } finally {
    metric('live_trips.provider_request', 1, { provider: 'busapi', outcome });
    metric('live_trips.provider_duration_ms', performance.now() - startedAt, { provider: 'busapi' });
  }
}
