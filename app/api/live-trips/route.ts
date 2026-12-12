import { NextRequest, NextResponse } from 'next/server';
import { load } from 'cheerio';
import { metric } from '@vercel/functions';
import { isDatabaseConfigured, pool } from '@/lib/db';

const SOURCE_ORIGIN = 'https://www.mmbusticket.com';
const MAX_RESPONSE_SIZE = 2_000_000;

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: NextRequest) {
  const search = request.nextUrl.searchParams;
  const from = search.get('from')?.trim() || '';
  const to = search.get('to')?.trim() || '';
  const date = search.get('date') || '';
  const seats = Number(search.get('seats') || '1');
  const foreignerParam = search.get('foreigner') || 'false';
  const vehicleType = search.get('vehicleType') || 'express';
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
    !['express', 'small'].includes(vehicleType)
  ) {
    return NextResponse.json({ error: 'Invalid trip search parameters.' }, { status: 400 });
  }

  const sourceUrl = new URL('/main/tripResultsFragment', SOURCE_ORIGIN);
  sourceUrl.searchParams.set('sourceId', from);
  sourceUrl.searchParams.set('destId', to);
  sourceUrl.searchParams.set('date', date);
  sourceUrl.searchParams.set('numSeats', String(seats));
  sourceUrl.searchParams.set('isForeigner', foreignerParam);
  sourceUrl.searchParams.set('vehicleType', vehicleType);

  const startedAt = performance.now();
  let outcome: 'success' | 'error' = 'error';
  try {
    const response = await fetch(sourceUrl, {
      headers: {
        Accept: 'text/html',
        'HX-Request': 'true',
        'User-Agent': 'MMBusTicket live trip search',
      },
      signal: AbortSignal.timeout(12_000),
      cache: 'no-store',
    });

    if (!response.ok) {
      console.error('Live trip provider returned an unsuccessful response.', response.status);
      return NextResponse.json({ error: 'Live trip data is temporarily unavailable.' }, { status: 502 });
    }

    const html = await response.text();
    if (html.length > MAX_RESPONSE_SIZE) {
      console.error('Live trip provider response exceeded the size limit.');
      return NextResponse.json({ error: 'Live trip data is temporarily unavailable.' }, { status: 502 });
    }

    const $ = load(html);
    const trips = $('div.trip-result[data-operator-id]')
      .toArray()
      .map((element) => {
        const card = $(element);
        const rawBookingHref = card.find('.area-action a.btn').attr('href');
        let providerTripId: string | null = null;

        if (rawBookingHref) {
          const parsedBookingUrl = new URL(rawBookingHref, SOURCE_ORIGIN);
          if (parsedBookingUrl.origin === SOURCE_ORIGIN && parsedBookingUrl.pathname.startsWith('/main/trip/')) {
            providerTripId = parsedBookingUrl.pathname.slice('/main/trip/'.length).split('/')[0] || null;
          }
        }

        const rawLogoUrl = card.find('.area-operator-info img.operator-logo').attr('src');
        let operatorLogoUrl: string | null = null;
        if (rawLogoUrl) {
          const parsedLogoUrl = new URL(rawLogoUrl, SOURCE_ORIGIN);
          if (parsedLogoUrl.protocol === 'https:') operatorLogoUrl = parsedLogoUrl.toString();
        }

        const departureAndArrival = card.find('.waypoint-schedule').toArray().map((schedule) =>
          $(schedule).text().replace(/\s+/g, ' ').trim(),
        );
        const priceText = card.find('.area-action .lead.text-success').text().replace(/\s+/g, ' ').trim();
        const price = Number(priceText.replace(/[^\d.]/g, ''));

        return {
          id: providerTripId || `${card.attr('data-operator-id')}-${departureAndArrival[0] || ''}`,
          providerTripId,
          operatorId: card.attr('data-operator-id') || '',
          operatorName: card.find('.area-operator-info .mb-2 small').first().text().trim(),
          operatorLogoUrl,
          departureTime: card.find('.trip-result-content-title .lead').first().text().trim(),
          departureSchedule: departureAndArrival[0] || '',
          arrivalSchedule: departureAndArrival[1] || '',
          busType: card.find('.trip-result-content-title > span.font-weight-bold').first().text().trim(),
          route: card.find('.area-trip-info > .mt-2 small').first().text().replace(/\s+/g, ' ').trim(),
          duration: card.find('.area-trip-info .small.text-muted').text().replace(/\s+/g, ' ').trim(),
          price: Number.isFinite(price) ? price : null,
          notes: card.find('.card-footer .text-muted').text().replace(/\s+/g, ' ').trim(),
          features: card.find('.operator-tag-seat-selection').toArray().map((feature) =>
            $(feature).text().replace(/\s+/g, ' ').trim(),
          ),
        };
      });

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
    console.error('Failed to retrieve live trips from the provider.', error);
    return NextResponse.json({ error: 'Live trip data is temporarily unavailable.' }, { status: 502 });
  } finally {
    metric('live_trips.provider_request', 1, { provider: 'mmbusticket', outcome });
    metric('live_trips.provider_duration_ms', performance.now() - startedAt, { provider: 'mmbusticket' });
  }
}
