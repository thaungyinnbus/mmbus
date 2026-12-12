import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adaptBusApiTrips } from '../lib/live-trip-adapter';

test('adapts schedule data and strips provider checkout URLs', () => {
  const trips = adaptBusApiTrips(
    {
      status: 'ok',
      trips: [{
        trip_id: 'stable-hash',
        provider_trip_id: '21-3888005-659-0-1',
        operator: 'Mandalar Minn Express',
        departure_time: '07:00 AM',
        arrival: '04:00 PM',
        duration: '9 Hr',
        price_mmk: 45000,
        trip_text: 'Visible trip details',
        booking_url: 'https://www.mmbusticket.com/main/trip/provider',
        source_links: ['https://www.mmbusticket.com/main/trip/provider'],
      }],
    },
    'Yangon',
    'Mandalay',
    'express',
  );

  assert.equal(trips?.length, 1);
  assert.deepEqual(trips?.[0], {
    id: '21-3888005-659-0-1',
    providerTripId: '21-3888005-659-0-1',
    operatorId: '21',
    operatorName: 'Mandalar Minn Express',
    operatorLogoUrl: null,
    departureTime: '07:00 AM',
    departureSchedule: '07:00 AM',
    arrivalSchedule: '04:00 PM',
    busType: 'Express bus',
    route: 'Yangon - Mandalay',
    duration: '9 Hr',
    price: 45000,
    notes: '',
    features: [],
    bookingUrl: null,
    bookingMessage: 'This trip has not been synced to local inventory.',
  });
});

test('rejects malformed Busapi responses instead of returning empty schedules', () => {
  assert.equal(adaptBusApiTrips({ status: 'error', trips: [] }, 'Yangon', 'Mandalay', 'express'), null);
  assert.equal(adaptBusApiTrips({
    status: 'ok',
    trips: [{ trip_id: 'missing-provider-shape' }],
  }, 'Yangon', 'Mandalay', 'express'), null);
});
