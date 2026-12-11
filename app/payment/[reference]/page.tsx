'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { Header } from '@/components/header';
import { Footer } from '@/components/footer';
import { Booking, Trip } from '@/lib/types';
import { format } from 'date-fns';
import {
  Building2, Smartphone, CheckCircle2, AlertCircle, Clock, Lock, Copy, Check,
  RefreshCw, UploadCloud
} from 'lucide-react';

type ManualPaymentMethod = {
  method_key: string;
  display_name: string;
  merchant_account_name: string;
  merchant_account_number: string;
  qr_image_url: string | null;
  instructions: string | null;
};

type PaymentRecord = {
  id: string;
  payment_method: string | null;
  transaction_ref: string | null;
  payment_status: string;
  amount: number | string | null;
  currency: string;
  transfer_at: string | null;
  created_at: string;
  has_proof: boolean;
};

function localDateTimeValue() {
  const date = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
  return date.toISOString().slice(0, 16);
}

function PaymentPage() {
  const params = useParams();
  const router = useRouter();
  const bookingReference = params.reference as string;

  const [loading, setLoading] = useState(true);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [trip, setTrip] = useState<Trip | null>(null);
  const [methods, setMethods] = useState<ManualPaymentMethod[]>([]);
  const [paymentHistory, setPaymentHistory] = useState<PaymentRecord[]>([]);
  const [selectedPayment, setSelectedPayment] = useState<string>('');
  const [transactionRef, setTransactionRef] = useState('');
  const [transferAt, setTransferAt] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);

  const loadPaymentHistory = useCallback(async () => {
    const phone = sessionStorage.getItem('verified_booking_phone') || '';
    const response = await fetch(`/api/bookings/${encodeURIComponent(bookingReference)}/payments`, {
      headers: { 'x-booking-phone': phone },
      cache: 'no-store',
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Unable to load payment status.');
    setPaymentHistory(result.payments || []);
  }, [bookingReference]);

  useEffect(() => {
    let active = true;
    async function fetchBooking() {
      setLoading(true);
      try {
        const phone = sessionStorage.getItem('verified_booking_phone') || '';
        const [bookingResponse, methodsResponse] = await Promise.all([
          fetch(`/api/bookings/${encodeURIComponent(bookingReference)}`, {
            headers: { 'x-booking-phone': phone },
            cache: 'no-store',
          }),
          fetch('/api/payment-methods', { cache: 'no-store' }),
        ]);
        const [bookingResult, methodsResult] = await Promise.all([
          bookingResponse.json(),
          methodsResponse.json(),
        ]);
        if (!bookingResponse.ok || !bookingResult.booking) {
          throw new Error('Verify your booking reference and passenger phone on the Find Booking page.');
        }
        if (!methodsResponse.ok) throw new Error(methodsResult.error || 'Unable to load payment methods.');
        if (!active) return;
        setBooking(bookingResult.booking);
        setTrip(bookingResult.trip);
        setMethods(methodsResult.methods || []);
        setTransferAt(localDateTimeValue());
        await loadPaymentHistory();
      } catch (err) {
        if (active) setLoadError(err instanceof Error ? err.message : 'Unable to load this booking.');
      } finally {
        if (active) setLoading(false);
      }
    }

    void fetchBooking();
    return () => { active = false; };
  }, [bookingReference, loadPaymentHistory]);

  useEffect(() => {
    if (!booking) return;
    const interval = window.setInterval(() => {
      loadPaymentHistory().catch((error: unknown) => {
        setPaymentError(error instanceof Error ? error.message : 'Unable to refresh payment status.');
      });
    }, 15000);
    return () => window.clearInterval(interval);
  }, [booking, loadPaymentHistory]);

  const handlePayment = async () => {
    if (!selectedPayment || !transactionRef.trim() || !proofFile || !transferAt || !booking) return;

    setProcessing(true);
    setPaymentError(null);
    try {
      const transferDate = new Date(transferAt);
      if (!Number.isFinite(transferDate.getTime()) || transferDate.getTime() > Date.now() + 5 * 60 * 1000) {
        throw new Error('Enter a valid transfer date and time.');
      }
      const form = new FormData();
      form.set('paymentMethod', selectedPayment);
      form.set('transactionRef', transactionRef.trim());
      form.set('amount', Number(booking.total_amount).toFixed(2));
      form.set('currency', 'MMK');
      form.set('transferAt', transferDate.toISOString());
      form.set('proof', proofFile);
      const response = await fetch(`/api/bookings/${encodeURIComponent(bookingReference)}/payment`, {
        method: 'POST',
        headers: {
          'x-booking-phone': sessionStorage.getItem('verified_booking_phone') || '',
        },
        body: form,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to submit payment');
      router.push(`/confirmation/${bookingReference}`);
    } catch (error) {
      setPaymentError(error instanceof Error ? error.message : 'Unable to submit payment');
    } finally {
      setProcessing(false);
    }
  };

  const copyReference = () => {
    navigator.clipboard.writeText(bookingReference);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat('en-US').format(price);
  };

  const selectedMethod = methods.find((method) => method.method_key === selectedPayment);
  const latestPayment = paymentHistory[0];
  const paymentAwaitingReview = Boolean(
    latestPayment?.transaction_ref
    && ['pending', 'under_review'].includes(latestPayment.payment_status),
  );
  const paymentClosed = booking?.payment_status === 'paid' || latestPayment?.payment_status === 'expired';

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-500" />
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header />
        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="max-w-lg text-center">
            <AlertCircle className="h-12 w-12 text-amber-400 mx-auto mb-4" />
            <h1 className="text-2xl font-bold text-white mb-3">Booking details unavailable</h1>
            <p className="text-slate-400 mb-6">{loadError || 'Verify your booking to continue.'}</p>
            <Link href="/find-booking" className="btn-primary inline-flex rounded-xl px-6 py-3">Find your booking</Link>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Header />

      <main className="flex-1 py-8">
        <div className="container mx-auto px-4 max-w-4xl">
          {/* Progress Steps */}
          <div className="flex items-center justify-center gap-4 mb-8">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-teal-500 flex items-center justify-center text-white text-sm font-medium">
                <CheckCircle2 className="h-4 w-4" />
              </div>
              <span className="text-teal-400 text-sm">Select Seats</span>
            </div>
            <div className="w-20 h-px bg-teal-500" />
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-teal-500 flex items-center justify-center text-white text-sm font-medium">
                <CheckCircle2 className="h-4 w-4" />
              </div>
              <span className="text-teal-400 text-sm">Passenger Details</span>
            </div>
            <div className="w-20 h-px bg-slate-600" />
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-orange-500 flex items-center justify-center text-white text-sm font-medium">
                3
              </div>
              <span className="text-orange-400 text-sm">Payment</span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Payment Methods */}
            <div className="bg-slate-900/60 backdrop-blur-sm rounded-xl border border-slate-700/50 p-6">
              <h2 className="text-xl font-bold text-white mb-6 flex items-center gap-2">
                <Smartphone className="h-5 w-5 text-orange-500" />
                Select Payment Method
              </h2>

              {paymentAwaitingReview ? (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4" role="status">
                  <p className="font-semibold text-amber-300">Payment submitted for review</p>
                  <p className="mt-1 text-sm text-amber-100/80">
                    Reference {latestPayment?.transaction_ref} is awaiting administrator verification.
                  </p>
                </div>
              ) : paymentClosed ? (
                <div className="rounded-xl border border-teal-500/30 bg-teal-500/10 p-4" role="status">
                  <p className="font-semibold text-teal-300">
                    {booking.payment_status === 'paid' ? 'Payment verified' : 'This booking has expired.'}
                  </p>
                  {booking.payment_status === 'paid' && (
                    <Link href={`/confirmation/${bookingReference}`} className="mt-2 inline-block text-sm text-teal-200 underline">
                      View booking confirmation
                    </Link>
                  )}
                </div>
              ) : (
                <>
                  {methods.length === 0 ? (
                    <p className="rounded-xl border border-slate-700 bg-slate-800/50 p-4 text-sm text-slate-300">
                      No payment methods are currently available. Please contact the operator.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {methods.map((method) => (
                  <button
                    key={method.method_key}
                    type="button"
                    onClick={() => setSelectedPayment(method.method_key)}
                    className={`p-4 rounded-xl border transition-all flex items-center gap-3 ${
                      selectedPayment === method.method_key
                        ? 'border-orange-500 bg-orange-500/10'
                        : 'border-slate-700 bg-slate-800/50 hover:border-slate-600'
                    }`}
                  >
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                      method.method_key === 'bank_transfer' ? 'bg-teal-600' : 'bg-orange-500'
                    }`}>
                      {method.method_key === 'bank_transfer'
                        ? <Building2 className="h-5 w-5 text-white" />
                        : <Smartphone className="h-5 w-5 text-white" />}
                    </div>
                    <span className={`font-medium ${
                      selectedPayment === method.method_key ? 'text-orange-400' : 'text-slate-300'
                    }`}>
                      {method.display_name}
                    </span>
                  </button>
                      ))}
                    </div>
                  )}

                  {selectedMethod && (
                    <div className="mt-6 space-y-4 rounded-xl border border-slate-700/50 bg-slate-800/50 p-4">
                      <h3 className="font-medium text-white">{selectedMethod.display_name} payment details</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                        <div>
                          <p className="text-slate-400">Account name</p>
                          <p className="text-white">{selectedMethod.merchant_account_name}</p>
                        </div>
                        <div>
                          <p className="text-slate-400">Account / phone number</p>
                          <p className="text-white">{selectedMethod.merchant_account_number}</p>
                        </div>
                      </div>
                      {selectedMethod.qr_image_url && (
                        <div className="rounded-lg bg-white p-3 w-fit">
                          <Image
                            src={selectedMethod.qr_image_url}
                            alt={`${selectedMethod.display_name} payment QR code`}
                            width={160}
                            height={160}
                            unoptimized
                            className="h-40 w-40 object-contain"
                          />
                        </div>
                      )}
                      {selectedMethod.instructions && (
                        <p className="whitespace-pre-wrap text-sm text-slate-300">{selectedMethod.instructions}</p>
                      )}
                      <label className="block text-sm text-slate-300" htmlFor="transaction-reference">
                        Transaction reference
                        <input
                          id="transaction-reference"
                          value={transactionRef}
                          onChange={(event) => setTransactionRef(event.target.value)}
                          maxLength={120}
                          required
                          className="w-full input-dark rounded-lg px-3 py-2 mt-2"
                          placeholder="Enter the transfer reference"
                        />
                      </label>
                      <label className="block text-sm text-slate-300" htmlFor="transfer-time">
                        Transfer date and time
                        <input
                          id="transfer-time"
                          type="datetime-local"
                          value={transferAt}
                          onChange={(event) => setTransferAt(event.target.value)}
                          required
                          className="w-full input-dark rounded-lg px-3 py-2 mt-2"
                        />
                      </label>
                      <label className="block text-sm text-slate-300" htmlFor="payment-proof">
                        Transfer proof (PNG, JPEG or PDF; up to 5 MB)
                        <span className="mt-2 flex items-center gap-2 rounded-lg border border-dashed border-slate-600 px-3 py-3 text-slate-400">
                          <UploadCloud className="h-4 w-4" />
                          {proofFile ? proofFile.name : 'Choose receipt or screenshot'}
                        </span>
                        <input
                          id="payment-proof"
                          type="file"
                          accept="image/png,image/jpeg,application/pdf"
                          required
                          className="sr-only"
                          onChange={(event) => {
                            const file = event.target.files?.[0] || null;
                            if (file && file.size > 5 * 1024 * 1024) {
                              setProofFile(null);
                              setPaymentError('Proof file must be 5 MB or smaller.');
                              event.target.value = '';
                              return;
                            }
                            setPaymentError(null);
                            setProofFile(file);
                          }}
                        />
                      </label>
                    </div>
                  )}
                </>
              )}
              {paymentError && <p role="alert" className="text-sm text-red-400 mt-4">{paymentError}</p>}

              <button
                onClick={handlePayment}
                disabled={
                  paymentAwaitingReview || paymentClosed || methods.length === 0
                  || !selectedPayment || !transactionRef.trim() || !transferAt || !proofFile || processing
                }
                className="w-full btn-primary py-4 rounded-xl text-lg font-semibold mt-6 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {processing ? (
                  <>
                    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white" />
                    Processing...
                  </>
                ) : (
                  <>
                    <Lock className="h-5 w-5" />
                    Submit Payment for Review
                  </>
                )}
              </button>

              <section className="mt-8 border-t border-slate-700/50 pt-5">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="font-semibold text-white">Payment status</h3>
                  <button
                    type="button"
                    onClick={() => {
                      setHistoryLoading(true);
                      loadPaymentHistory()
                        .catch((error: unknown) => setPaymentError(error instanceof Error ? error.message : 'Unable to refresh payment status.'))
                        .finally(() => setHistoryLoading(false));
                    }}
                    disabled={historyLoading}
                    className="inline-flex items-center gap-2 text-sm text-orange-400 hover:text-orange-300 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-4 w-4 ${historyLoading ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>
                {paymentHistory.length === 0 ? (
                  <p className="text-sm text-slate-400">No payment has been submitted yet.</p>
                ) : (
                  <ul className="space-y-3">
                    {paymentHistory.map((payment) => (
                      <li key={payment.id} className="rounded-lg bg-slate-800/60 p-3 text-sm">
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-medium text-white">{payment.payment_method || 'Manual payment'}</span>
                          <span className={payment.payment_status === 'verified' ? 'text-teal-300' : payment.payment_status === 'rejected' || payment.payment_status === 'expired' ? 'text-red-300' : 'text-amber-300'}>
                            {payment.payment_status.replaceAll('_', ' ')}
                          </span>
                        </div>
                        <p className="mt-1 break-all text-slate-400">Reference: {payment.transaction_ref || 'Not submitted'}</p>
                        <p className="text-slate-400">
                          {payment.amount ? `${payment.currency} ${formatPrice(Number(payment.amount))} · ` : ''}
                          Submitted {format(new Date(payment.created_at), 'MMM d, yyyy h:mm a')}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {/* Booking Summary */}
            <div className="bg-slate-900/60 backdrop-blur-sm rounded-xl border border-slate-700/50 p-6">
              <h2 className="text-xl font-bold text-white mb-4">Booking Summary</h2>

              {/* Booking Reference */}
              <div className="bg-slate-800/50 rounded-xl p-4 mb-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-slate-400">Booking Reference</p>
                    <p className="text-xl font-bold text-orange-500 font-mono">{bookingReference}</p>
                  </div>
                  <button
                    onClick={copyReference}
                    className="p-2 hover:bg-slate-700 rounded-lg transition-colors"
                  >
                    {copied ? (
                      <Check className="h-5 w-5 text-teal-400" />
                    ) : (
                      <Copy className="h-5 w-5 text-slate-400" />
                    )}
                  </button>
                </div>
              </div>

              {/* Trip Details */}
              <div className="space-y-4 pb-4 border-b border-slate-700/50">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-400">Passenger</span>
                  <span className="text-white font-medium">{booking?.passenger_name}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-400">Phone</span>
                  <span className="text-white">{booking?.passenger_phone}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-400">Seats</span>
                  <span className="text-white font-medium">{booking?.seat_numbers?.join(', ')}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-400">Date</span>
                  <span className="text-white">
                    {trip && format(new Date(trip.departure_time), 'MMM d, yyyy')}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-400">Departure</span>
                  <span className="text-white">
                    {trip && format(new Date(trip.departure_time), 'hh:mm a')}
                  </span>
                </div>
              </div>

              {/* Total */}
              <div className="pt-4">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-slate-300 text-lg">Total Amount</span>
                  <span className="text-3xl font-bold text-orange-500">
                    MMK {formatPrice(booking?.total_amount || 0)}
                  </span>
                </div>
                <p className="text-xs text-slate-500 text-center">
                  Payment is reviewed manually. Your booking is confirmed only after an administrator verifies your transfer.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}

export default function PaymentPageWrapper() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-500" />
      </div>
    }>
      <PaymentPage />
    </Suspense>
  );
}
