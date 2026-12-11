'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Header } from '@/components/header';
import { Footer } from '@/components/footer';
import { database } from '@/lib/db-client';
import { Booking, Trip, Operator, City, Bus as BusType } from '@/lib/types';
import { format } from 'date-fns';
import {
  CheckCircle2, Download, Mail, Phone, MapPin, Clock,
  Bus, User, Ticket, Share2, Home, Copy, Check
} from 'lucide-react';

interface TripWithDetails extends Trip {
  operators: Operator;
  buses: BusType;
  fromCity: City;
  toCity: City;
}

interface PaymentStatusRecord {
  id: string;
  payment_method: string | null;
  transaction_ref: string | null;
  payment_status: string;
  amount: number | string | null;
  currency: string;
  created_at: string;
}

function ConfirmationPage() {
  const params = useParams();
  const bookingReference = params.reference as string;

  const [loading, setLoading] = useState(true);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [trip, setTrip] = useState<TripWithDetails | null>(null);
  const [paymentHistory, setPaymentHistory] = useState<PaymentStatusRecord[]>([]);
  const [copied, setCopied] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refreshBooking = useCallback(async () => {
    const phone = sessionStorage.getItem('verified_booking_phone') || '';
    const [response, paymentsResponse] = await Promise.all([
      fetch(`/api/bookings/${encodeURIComponent(bookingReference)}`, {
        headers: { 'x-booking-phone': phone },
        cache: 'no-store',
      }),
      fetch(`/api/bookings/${encodeURIComponent(bookingReference)}/payments`, {
        headers: { 'x-booking-phone': phone },
        cache: 'no-store',
      }),
    ]);
    const result = await response.json();
    const data = result.booking;
    if (!response.ok || !data || !result.trip?.routes) {
      throw new Error('Verify your booking reference and passenger phone on the Find Booking page.');
    }
    setBooking(data);
    setTrip({
      ...result.trip,
      operators: result.trip.operators as Operator,
      buses: result.trip.buses as BusType,
      fromCity: result.trip.routes.from_city,
      toCity: result.trip.routes.to_city,
    } as TripWithDetails);
    if (!paymentsResponse.ok) {
      const paymentResult = await paymentsResponse.json();
      throw new Error(paymentResult.error || 'Unable to load payment status.');
    }
    const paymentResult = await paymentsResponse.json();
    setPaymentHistory(paymentResult.payments || []);
    setLoadError(null);
  }, [bookingReference]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        await refreshBooking();
      } catch (err) {
        if (active) setLoadError(err instanceof Error ? err.message : 'Unable to load this booking.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const interval = window.setInterval(() => {
      refreshBooking().catch((err: unknown) => {
        if (active) setLoadError(err instanceof Error ? err.message : 'Unable to refresh booking status.');
      });
    }, 15000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [refreshBooking]);

  const copyReference = () => {
    navigator.clipboard.writeText(bookingReference);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadTicket = () => {
    // Create printable ticket content
    const ticketContent = `
MM-BusTicket Pro - ${booking?.payment_status === 'paid' ? 'E-TICKET' : 'BOOKING RECEIPT'}
============================

Booking Reference: ${booking?.booking_reference}

Passenger: ${booking?.passenger_name}
Phone: ${booking?.passenger_phone}
Email: ${booking?.passenger_email || 'N/A'}

Trip Details:
${trip?.operators?.name}
${trip?.fromCity?.name} → ${trip?.toCity?.name}
Date: ${trip ? format(new Date(trip.departure_time), 'EEEE, MMMM d, yyyy') : ''}
Departure: ${trip ? format(new Date(trip.departure_time), 'hh:mm a') : ''}

Seats: ${booking?.seat_numbers?.join(', ')}
Payment Status: ${paymentStatusLabel}
Total Amount: MMK ${booking?.total_amount?.toLocaleString()}

${isPaymentVerified ? 'Please arrive at the bus station 45 minutes before departure. Present this e-ticket and valid ID to board.' : 'This is a booking receipt, not a boarding ticket. Payment must be verified before travel.'}

Need help? Call: 09 4040 40008
    `;

    const blob = new Blob([ticketContent], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ticket-${bookingReference}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shareTicket = async () => {
    const shareText = `
My Bus ${isPaymentVerified ? 'Ticket' : 'Booking'} (${bookingReference})
${trip?.fromCity?.name} → ${trip?.toCity?.name}
${trip ? format(new Date(trip.departure_time), 'MMM d, yyyy hh:mm a') : ''}
Seats: ${booking?.seat_numbers?.join(', ')}
Payment status: ${paymentStatusLabel}
Booked via MM-BusTicket Pro
    `;

    if (navigator.share) {
      try {
        await navigator.share({
          title: 'My Bus Ticket',
          text: shareText,
        });
      } catch (err) {
        console.log('Share cancelled');
      }
    } else {
      navigator.clipboard.writeText(shareText);
      alert('Ticket details copied to clipboard!');
    }
  };

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat('en-US').format(price);
  };

  const latestPayment = paymentHistory[0];
  const paymentStatus = booking?.payment_status === 'paid'
    ? 'verified'
    : latestPayment?.payment_status || booking?.payment_status || 'pending';
  const isPaymentVerified = paymentStatus === 'verified';
  const paymentStatusLabel = paymentStatus.replaceAll('_', ' ');

  if (loading) {
    return (
      <div className= "min-h-screen flex items-center justify-center" >
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-500" />
        </div>
    );
  }

  if (!booking || !trip) {
    return (
      <div className= "min-h-screen flex flex-col" >
      <Header />
      < main className = "flex-1 flex items-center justify-center px-4 py-12" >
        <div className="max-w-lg text-center" >
          <CheckCircle2 className="h-12 w-12 text-amber-400 mx-auto mb-4" />
            <h1 className="text-2xl font-bold text-white mb-3" > Ticket details unavailable </h1>
              < p className = "text-slate-400 mb-6" > { loadError || 'Verify your booking to view this ticket.'
  } </p>
    < Link href = "/find-booking" className = "btn-primary inline-flex rounded-xl px-6 py-3" > Find your booking </Link>
      </div>
      </main>
      < Footer />
      </div>
    );
}

return (
  <div className= "min-h-screen flex flex-col" >
  <Header />

  < main className = "flex-1 py-8 md:py-12" >
    <div className="container mx-auto px-4 max-w-3xl" >
    {/* Success Banner */ }
      < div className = "text-center mb-8 animate-fade-in" >
        <div className="w-20 h-20 rounded-full bg-gradient-to-br from-teal-500 to-teal-600 flex items-center justify-center mx-auto mb-4 shadow-lg shadow-teal-500/25" >
          <CheckCircle2 className="h-10 w-10 text-white" />
            </div>
            < h1 className = "text-3xl md:text-4xl font-bold text-white mb-2" >
            { isPaymentVerified
              ? 'Booking Confirmed!'
              : paymentStatus === 'under_review' || paymentStatus === 'pending'
                ? 'Payment Submitted — Under Review'
                : paymentStatus === 'rejected'
                  ? 'Payment Rejected — Please Retry'
                  : paymentStatus === 'expired' || booking?.status === 'cancelled'
                    ? 'Booking Expired'
                    : 'Booking Received — Payment Pending'}
</h1>
  < p className = "text-slate-400" >
    {isPaymentVerified
      ? `Booking details are saved for ${booking?.passenger_phone}`
      : `Payment status: ${paymentStatusLabel}. This booking is not confirmed until payment is verified.`}
      </p>
  {loadError && <p role="status" className="mt-2 text-sm text-amber-300">Status refresh issue: {loadError}</p>}
      </div>

          {/* E-Ticket Card */ }
  < div className = "bg-slate-900/80 backdrop-blur-xl rounded-2xl border border-slate-700/50 overflow-hidden shadow-2xl" >
  {/* Header */ }
  < div className = "bg-gradient-to-r from-orange-500 to-orange-600 px-6 py-4 flex items-center justify-between" >
    <div className="flex items-center gap-3" >
      <Bus className="h-6 w-6 text-white" />
        <span className="text-white font-bold text-lg" > MM - BusTicket Pro </span>
          </div>
          < div className = "text-right" >
            <span className="text-xs text-orange-200" > Booking Reference </span>
              < div className = "flex items-center gap-2" >
                <span className="text-white font-mono font-bold" > { bookingReference } </span>
                  < button
onClick = { copyReference }
className = "p-1 hover:bg-orange-400 rounded transition-colors"
  >
  {
    copied?(
                      <Check className = "h-4 w-4 text-white" />
                    ): (
        <Copy className = "h-4 w-4 text-white" />
                    )}
</button>
  </div>
  </div>
  </div>

{/* Body */ }
<div className="p-6 space-y-6" >
{/* Operator & Trip */ }
  < div className = "flex items-center gap-4" >
    {
      trip?.operators?.logo_url?(
                  <img
                    src = { trip.operators.logo_url }
                    alt = { trip.operators.name }
                    className = "w-14 h-14 rounded-lg object-cover"
          />
                ): (
          <div className = "w-14 h-14 rounded-lg bg-gradient-to-br from-orange-500 to-teal-500 flex items-center justify-center">
                    <Bus className = "h-7 w-7 text-white" />
    </div>
                )}
<div>
  <h2 className="text-xl font-bold text-white" > { trip?.operators?.name } </h2>
    < p className = "text-slate-400 text-sm" > { trip?.buses?.bus_type || 'Express Bus'}</p>
      </div>
      </div>

{/* Route */ }
<div className="flex items-center gap-4 py-4 px-4 bg-slate-800/50 rounded-xl" >
  <div className="text-center flex-1" >
    <p className="text-2xl font-bold text-white" >
      { trip? format(new Date(trip.departure_time), 'hh:mm') : '--:--'}
</p>
  < p className = "text-sm text-slate-400" > { trip?.fromCity?.name } </p>
    </div>
    < div className = "flex flex-col items-center" >
      <div className="w-24 h-px bg-gradient-to-r from-orange-500 to-teal-500" />
        <div className="my-2 px-3 py-1 bg-slate-900 rounded-full text-xs text-slate-400" >
          Direct
          </div>
          < div className = "w-24 h-px bg-gradient-to-r from-teal-500 to-orange-500" />
            </div>
            < div className = "text-center flex-1" >
              <p className="text-2xl font-bold text-white" >
                { trip?.arrival_time? format(new Date(trip.arrival_time), 'hh:mm') : '--:--'}
</p>
  < p className = "text-sm text-slate-400" > { trip?.toCity?.name } </p>
    </div>
    </div>

{/* Date */ }
<div className="flex items-center gap-3 text-slate-300" >
  <Clock className="h-5 w-5 text-orange-500" />
    <span className="text-lg" >
      { trip? format(new Date(trip.departure_time), 'EEEE, MMMM d, yyyy') : ''}
</span>
  </div>

{/* Divider with dots */ }
<div className="relative py-2" >
  <div className="absolute left-0 top-1/2 -translate-y-1/2 w-4 h-4 bg-slate-950 rounded-full border-l-2 border-slate-700" />
    <div className="absolute right-0 top-1/2 -translate-y-1/2 w-4 h-4 bg-slate-950 rounded-full border-r-2 border-slate-700" />
      <div className="border-t-2 border-dashed border-slate-700" />
        </div>

{/* Passenger & Seats */ }
<div className="grid grid-cols-2 gap-4" >
  <div>
  <p className="text-xs text-slate-400 mb-1 flex items-center gap-1" >
    <User className="h-3 w-3" /> Passenger
      </p>
      < p className = "text-white font-medium" > { booking?.passenger_name } </p>
        </div>
        < div >
        <p className="text-xs text-slate-400 mb-1 flex items-center gap-1" >
          <Ticket className="h-3 w-3" /> Seats
            </p>
            < p className = "text-white font-medium" > { booking?.seat_numbers?.join(', ') } </p>
              </div>
              < div >
              <p className="text-xs text-slate-400 mb-1 flex items-center gap-1" >
                <Phone className="h-3 w-3" /> Phone
                  </p>
                  < p className = "text-white" > { booking?.passenger_phone } </p>
                    </div>
                    < div >
                    <p className="text-xs text-slate-400 mb-1" > Passenger Type </p>
                      < p className = "text-white" > { booking?.is_foreigner? 'Foreign Traveller': 'Local Traveller' } </p>
                        </div>
                        </div>

{/* Total amount */ }
<div className="flex items-center justify-between py-4 px-4 bg-gradient-to-r from-orange-500/10 to-teal-500/10 rounded-xl border border-orange-500/20" >
  <span className="text-slate-300 font-medium" > { isPaymentVerified ? 'Total Paid' : 'Total Amount'}</span>
    < span className = "text-2xl font-bold text-orange-500" >
      MMK { formatPrice(booking?.total_amount || 0) }
</span>
  </div>

{/* Important Info */ }
<div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-4" >
  <h4 className="font-medium text-amber-400 mb-2" > Important Information </h4>
    < ul className = "text-sm text-amber-200 space-y-1" >
      {isPaymentVerified
        ? <li>Please arrive at the bus station 45 minutes before departure.</li>
        : <li>This booking is not a boarding ticket until payment is verified.</li>}
        < li > { isPaymentVerified ? 'Present this e-ticket and valid ID to board.' : paymentStatus === 'rejected' ? 'The payment was rejected. Submit a new transaction with proof before boarding.' : paymentStatus === 'expired' ? 'This booking has expired and the seats may have been released.' : 'Your payment is awaiting verification by an administrator.'}</li>
          < li > { booking?.is_foreigner? 'Ensure you have Immigration Form C ready.': 'NRC is required for verification.' } </li>
          {!isPaymentVerified && paymentStatus !== 'expired' && (
            <li><Link href={`/payment/${bookingReference}`} className="font-medium text-orange-300 underline">Open payment and status details</Link></li>
          )}
          </ul>
          </div>
          {paymentHistory.length > 0 && (
            <section aria-label="Payment history" className="rounded-xl border border-slate-700/50 bg-slate-800/40 p-4">
              <h3 className="mb-3 font-semibold text-white">Payment history</h3>
              <ul className="space-y-3">
                {paymentHistory.map((payment) => (
                  <li key={payment.id} className="border-b border-slate-700/50 pb-3 last:border-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium text-white">{payment.payment_method || 'Manual payment'}</span>
                      <span className="text-sm capitalize text-amber-300">{payment.payment_status.replaceAll('_', ' ')}</span>
                    </div>
                    <p className="mt-1 break-all text-sm text-slate-400">Reference: {payment.transaction_ref || 'Not submitted'}</p>
                    <p className="text-xs text-slate-500">
                      {payment.amount ? `${payment.currency} ${formatPrice(Number(payment.amount))} · ` : ''}
                      {format(new Date(payment.created_at), 'MMM d, yyyy h:mm a')}
                    </p>
                  </li>
                ))}
              </ul>
              {loadError && <p role="status" className="mt-3 text-xs text-amber-300">Status refresh issue: {loadError}</p>}
            </section>
          )}
          </div>

{/* Actions */ }
<div className="grid grid-cols-3 gap-3 p-4 border-t border-slate-700/50 bg-slate-800/30" >
  <button
                onClick={ downloadTicket }
className = "flex flex-col items-center gap-2 p-3 rounded-xl hover:bg-slate-700/50 transition-colors"
  >
  <Download className="h-5 w-5 text-teal-400" />
    <span className="text-xs text-slate-300" > Download </span>
      </button>
      < button
onClick = { shareTicket }
className = "flex flex-col items-center gap-2 p-3 rounded-xl hover:bg-slate-700/50 transition-colors"
  >
  <Share2 className="h-5 w-5 text-teal-400" />
    <span className="text-xs text-slate-300" > Share </span>
      </button>
      < Link
href = "/"
className = "flex flex-col items-center gap-2 p-3 rounded-xl hover:bg-slate-700/50 transition-colors"
  >
  <Home className="h-5 w-5 text-teal-400" />
    <span className="text-xs text-slate-300" > Home </span>
      </Link>
      </div>
      </div>

{/* Support */ }
<div className="mt-8 text-center" >
  <p className="text-slate-400 mb-2" > Need help with your booking ? </p>
    < a
              href = "tel:09777111811"
className = "inline-flex items-center gap-2 text-teal-400 hover:text-teal-300 transition-colors"
  >
  <Phone className="h-4 w-4" />
    <span className="font-medium" >09 4040 40008 </span>
      </a>
      < span className = "text-slate-600 mx-2" >| </span>
        < Link href = "/help" className = "text-teal-400 hover:text-teal-300 transition-colors" >
          Help Center
            </Link>
            </div>
            </div>
            </main>

            < Footer />
            </div>
  );
}

export default function ConfirmationPageWrapper() {
  return (
    <Suspense fallback= {
      < div className = "min-h-screen flex items-center justify-center" >
    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-500" />
      </div>
}>
  <ConfirmationPage />
  </Suspense>
  );
}
