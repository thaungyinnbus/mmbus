'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, Bus, Clock, ExternalLink, MapPin } from 'lucide-react';

interface LiveTrip {
  id: string;
  operatorId: string;
  operatorName: string;
  operatorLogoUrl: string | null;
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
}

interface LiveTripResultsProps {
  from: string;
  to: string;
  date: string;
  seats: number;
  isForeigner: boolean;
  vehicleType: 'express' | 'small';
}

export function LiveTripResults({ from, to, date, seats, isForeigner, vehicleType }: LiveTripResultsProps) {
  const [trips, setTrips] = useState<LiveTrip[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      from,
      to,
      date,
      seats: String(seats),
      foreigner: String(isForeigner),
      vehicleType,
    });

    async function loadTrips() {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(`/api/live-trips?${params.toString()}`, {
          signal: controller.signal,
          cache: 'no-store',
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Live trip data is temporarily unavailable.');
        setTrips(result.trips);
      } catch (loadError) {
        if (controller.signal.aborted) return;
        console.error('Unable to load live trip results.', loadError);
        setError(loadError instanceof Error ? loadError.message : 'Live trip data is temporarily unavailable.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    loadTrips();
    return () => controller.abort();
  }, [from, to, date, seats, isForeigner, vehicleType]);

  return (
    <section className="mb-8" aria-labelledby="live-trip-results-heading">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="live-trip-results-heading" className="text-xl font-bold text-white">
            Live trips from MMBusTicket
          </h2>
          <p className="text-sm text-slate-400">
            Current schedules and fares from the provider. Booking and seat availability are confirmed on their site.
          </p>
        </div>
        {!loading && !error && (
          <span className="text-sm text-teal-300">{trips.length} live trips</span>
        )}
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-700/50 bg-slate-900/60 p-5 text-slate-300" role="status">
          Loading live schedules…
        </div>
      ) : error ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4" role="status">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
          <p className="text-sm text-amber-100">{error} Your local trip results are still shown below.</p>
        </div>
      ) : trips.length === 0 ? (
        <div className="rounded-xl border border-slate-700/50 bg-slate-900/60 p-5 text-slate-300">
          No live trips were found for this route and date.
        </div>
      ) : (
        <div className="space-y-4">
          {trips.map((trip) => (
            <article key={trip.id} className="rounded-xl border border-teal-500/20 bg-slate-900/70 p-5">
              <div className="flex flex-col gap-4 md:flex-row md:items-center">
                <div className="flex min-w-0 items-center gap-3 md:w-1/4">
                  {trip.operatorLogoUrl ? (
                    <img src={trip.operatorLogoUrl} alt="" className="h-11 w-11 rounded-lg object-cover" />
                  ) : (
                    <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-800">
                      <Bus className="h-5 w-5 text-teal-300" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-white">{trip.operatorName || 'Bus operator'}</p>
                    <p className="text-sm text-slate-400">{trip.busType || 'Express bus'}</p>
                  </div>
                </div>

                <div className="flex flex-1 items-center gap-3">
                  <div>
                    <p className="text-xl font-bold text-white">{trip.departureTime || 'Schedule'}</p>
                    <p className="flex items-center gap-1 text-xs text-slate-400">
                      <MapPin className="h-3 w-3" /> {from}
                    </p>
                  </div>
                  <div className="flex flex-1 items-center gap-2 text-slate-500">
                    <span className="h-px flex-1 bg-slate-700" />
                    <span className="flex items-center gap-1 whitespace-nowrap text-xs">
                      <Clock className="h-3 w-3" /> {trip.duration || 'Duration varies'}
                    </span>
                    <span className="h-px flex-1 bg-slate-700" />
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-white">{to}</p>
                    <p className="text-xs text-slate-400">{trip.arrivalSchedule || 'Estimated arrival'}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 md:flex-col md:items-end">
                  <div className="text-right">
                    <p className="text-xs text-slate-400">MMK per seat</p>
                    <p className="text-2xl font-bold text-orange-400">
                      {trip.price === null ? 'Check fare' : new Intl.NumberFormat('en-US').format(trip.price)}
                    </p>
                  </div>
                  {trip.bookingUrl ? (
                    <a
                      href={trip.bookingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-500"
                    >
                      View & book <ExternalLink className="h-4 w-4" />
                    </a>
                  ) : (
                    <span className="text-xs text-slate-400">Booking link unavailable</span>
                  )}
                </div>
              </div>

              {(trip.departureSchedule || trip.notes || trip.features.length > 0) && (
                <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-700/50 pt-3 text-xs text-slate-400">
                  {trip.departureSchedule && <span>{trip.departureSchedule}</span>}
                  {trip.features.map((feature) => <span key={feature}>{feature}</span>)}
                  {trip.notes && <span>{trip.notes}</span>}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
