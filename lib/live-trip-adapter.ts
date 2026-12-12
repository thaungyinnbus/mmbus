export interface LiveTrip {
  id: string;
  providerTripId: string | null;
  operatorId: string;
  operatorName: string;
  operatorLogoUrl: null;
  departureTime: string;
  departureSchedule: string;
  arrivalSchedule: string;
  busType: string;
  route: string;
  duration: string;
  price: number | null;
  notes: string;
  features: string[];
  bookingUrl: string | null;
  bookingMessage: string | null;
}

interface BusApiTrip {
  trip_id: string;
  provider_trip_id: string | null;
  operator: string | null;
  departure_time: string | null;
  arrival: string | null;
  duration: string | null;
  price_mmk: number | null;
  trip_text: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isBusApiTrip(value: unknown): value is BusApiTrip {
  if (!isRecord(value)) return false;
  return (
    typeof value.trip_id === 'string' &&
    value.trip_id.length > 0 &&
    isNullableString(value.provider_trip_id) &&
    isNullableString(value.operator) &&
    isNullableString(value.departure_time) &&
    isNullableString(value.arrival) &&
    isNullableString(value.duration) &&
    (value.price_mmk === null ||
      (typeof value.price_mmk === 'number' && Number.isFinite(value.price_mmk))) &&
    typeof value.trip_text === 'string'
  );
}

export function adaptBusApiTrips(
  response: unknown,
  from: string,
  to: string,
  vehicleType: 'express' | 'small',
): LiveTrip[] | null {
  if (!isRecord(response) || response.status !== 'ok' || !Array.isArray(response.trips)) {
    return null;
  }

  const trips = response.trips;
  if (!trips.every(isBusApiTrip)) return null;

  return trips.map((trip) => ({
    id: trip.provider_trip_id || trip.trip_id,
    providerTripId: trip.provider_trip_id,
    operatorId: trip.provider_trip_id?.split('-', 1)[0] || '',
    operatorName: trip.operator || 'Bus operator',
    operatorLogoUrl: null,
    departureTime: trip.departure_time || '',
    departureSchedule: trip.departure_time || '',
    arrivalSchedule: trip.arrival || '',
    busType: vehicleType === 'small' ? 'Small bus' : 'Express bus',
    route: `${from} - ${to}`,
    duration: trip.duration || '',
    price: trip.price_mmk,
    notes: '',
    features: [],
    bookingUrl: null,
    bookingMessage: 'This trip has not been synced to local inventory.',
  }));
}
