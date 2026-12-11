'use client';

import { useEffect, useState } from 'react';
import { database } from '@/lib/db-client';
import { AdminLayout } from '@/components/admin-layout';
import { BookingWithPayment } from '@/lib/types';
import Image from 'next/image';
import {
  Search, Download, Eye, RefreshCw, XCircle,
  CheckCircle, Clock, Ticket, TrendingUp, X, FileText
} from 'lucide-react';
import Link from 'next/link';

const paymentColors: Record<string, string> = {
  paid: 'bg-green-500/10 text-green-400 border-green-500/20',
  pending: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  under_review: 'bg-orange-500/10 text-orange-300 border-orange-500/20',
  verified: 'bg-green-500/10 text-green-400 border-green-500/20',
  rejected: 'bg-red-500/10 text-red-400 border-red-500/20',
  expired: 'bg-slate-500/10 text-slate-400 border-slate-500/20',
  failed: 'bg-red-500/10 text-red-400 border-red-500/20',
  refunded: 'bg-slate-500/10 text-slate-400 border-slate-500/20',
};

type PaymentDetails = {
  payment: {
    id: string;
    payment_method: string | null;
    transaction_ref: string | null;
    payment_status: string;
    amount: number | string;
    currency: string;
    transfer_at: string | null;
    created_at: string;
    booking_reference: string;
    passenger_name: string;
    booking_amount: number | string;
    booking_status: string;
    payment_expires_at: string | null;
    has_proof: boolean;
    proof_mime_type: string | null;
    proof_file_name: string | null;
  };
  history: Array<{
    action: string;
    from_status: string | null;
    to_status: string;
    reason: string | null;
    created_at: string;
  }>;
};

export default function BookingsPage() {
  const [loading, setLoading] = useState(true);
  const [bookings, setBookings] = useState<BookingWithPayment[]>([]);
  const [search, setSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [paymentDetails, setPaymentDetails] = useState<PaymentDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [reviewingPaymentId, setReviewingPaymentId] = useState<string | null>(null);
  const [rejectingPaymentId, setRejectingPaymentId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    fetchBookings();
  }, []);

  const fetchBookings = async () => {
    try {
      const { data, error } = await database
        .from('bookings')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);

      if (error) throw error;
      setBookings(data || []);
    } catch (error) {
      console.error('Error fetching bookings:', error);
    } finally {
      setLoading(false);
    }
  };

  const verifyPayment = async (paymentId: string, status: 'verified' | 'rejected') => {
    setReviewingPaymentId(paymentId);
    setActionError(null);
    try {
      const response = await fetch(`/api/admin/payments/${encodeURIComponent(paymentId)}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(status === 'verified'
          ? { decision: 'approve' }
          : { decision: 'reject', reason: rejectionReason.trim() }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Payment review failed.');
      setRejectingPaymentId(null);
      setRejectionReason('');
      await fetchBookings();
      if (paymentDetails?.payment.id === paymentId) await fetchPaymentDetails(paymentId);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Payment review failed.');
    } finally {
      setReviewingPaymentId(null);
    }
  };

  const fetchPaymentDetails = async (paymentId: string) => {
    setDetailsLoading(true);
    setDetailError(null);
    try {
      const response = await fetch(`/api/admin/payments/${encodeURIComponent(paymentId)}`, { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to load payment details.');
      setPaymentDetails(result);
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : 'Unable to load payment details.');
    } finally {
      setDetailsLoading(false);
    }
  };

  const exportPayments = () => {
    window.location.assign('/api/admin/payments/export?status=all');
  };

  const filteredBookings = bookings.filter((booking) => {
    const matchesSearch =
      booking.booking_reference.toLowerCase().includes(search.toLowerCase()) ||
      booking.passenger_name.toLowerCase().includes(search.toLowerCase()) ||
      booking.passenger_phone.includes(search);
    const matchesPayment = paymentFilter === 'all'
      || booking.payment_status === paymentFilter
      || booking.latest_payment?.payment_status === paymentFilter;
    return matchesSearch && matchesPayment;
  });

  const stats = {
    total: bookings.length,
    paid: bookings.filter(b => b.payment_status === 'paid').length,
    pending: bookings.filter(b => b.payment_status === 'pending').length,
    failed: bookings.filter(b => b.payment_status === 'failed').length,
    revenue: bookings.filter(b => b.payment_status === 'paid').reduce((sum, b) => sum + Number(b.total_amount), 0),
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US').format(amount);
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-white">Bookings</h1>
            <p className="text-slate-400">Manage all ticket bookings</p>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={exportPayments} className="px-4 py-2 bg-slate-800 text-slate-300 rounded-lg hover:bg-slate-700 transition-colors flex items-center gap-2">
              <Download className="h-4 w-4" />
              Export
            </button>
            <button
              onClick={fetchBookings}
              className="p-2 bg-slate-800 text-slate-300 rounded-lg hover:bg-slate-700 transition-colors"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <div className="bg-slate-900/60 backdrop-blur-sm rounded-xl border border-slate-700/50 p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-blue-500/10">
                <Ticket className="h-5 w-5 text-blue-400" />
              </div>
              <div>
                <p className="text-slate-400 text-sm">Total</p>
                <p className="text-xl font-bold text-white">{stats.total}</p>
              </div>
            </div>
          </div>
          <div className="bg-slate-900/60 backdrop-blur-sm rounded-xl border border-slate-700/50 p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-green-500/10">
                <CheckCircle className="h-5 w-5 text-green-400" />
              </div>
              <div>
                <p className="text-slate-400 text-sm">Paid</p>
                <p className="text-xl font-bold text-white">{stats.paid}</p>
              </div>
            </div>
          </div>
          <div className="bg-slate-900/60 backdrop-blur-sm rounded-xl border border-slate-700/50 p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-amber-500/10">
                <Clock className="h-5 w-5 text-amber-400" />
              </div>
              <div>
                <p className="text-slate-400 text-sm">Pending</p>
                <p className="text-xl font-bold text-white">{stats.pending}</p>
              </div>
            </div>
          </div>
          <div className="bg-slate-900/60 backdrop-blur-sm rounded-xl border border-slate-700/50 p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-red-500/10">
                <XCircle className="h-5 w-5 text-red-400" />
              </div>
              <div>
                <p className="text-slate-400 text-sm">Failed</p>
                <p className="text-xl font-bold text-white">{stats.failed}</p>
              </div>
            </div>
          </div>
          <div className="bg-slate-900/60 backdrop-blur-sm rounded-xl border border-slate-700/50 p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-teal-500/10">
                <TrendingUp className="h-5 w-5 text-teal-400" />
              </div>
              <div>
                <p className="text-slate-400 text-sm">Revenue</p>
                <p className="text-xl font-bold text-white">K {formatCurrency(stats.revenue)}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col md:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-500" />
            <input
              type="text"
              placeholder="Search by reference, passenger..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full input-dark rounded-xl pl-12 pr-4 py-3"
            />
          </div>
          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value)}
            className="input-dark rounded-xl px-4 py-3 min-w-32"
          >
            <option value="all">All Payments</option>
            <option value="paid">Paid</option>
            <option value="pending">Pending</option>
            <option value="under_review">Under review</option>
            <option value="failed">Failed</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>

        {/* Bookings Table */}
        <div className="bg-slate-900/60 backdrop-blur-sm rounded-xl border border-slate-700/50 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-left text-sm text-slate-400 border-b border-slate-800">
                  <th className="px-6 py-4 font-medium">Reference</th>
                  <th className="px-6 py-4 font-medium">Passenger</th>
                  <th className="px-6 py-4 font-medium">Trip</th>
                  <th className="px-6 py-4 font-medium">Seats</th>
                  <th className="px-6 py-4 font-medium">Amount</th>
                  <th className="px-6 py-4 font-medium">Payment</th>
                  <th className="px-6 py-4 font-medium">Date</th>
                  <th className="px-6 py-4 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={8} className="px-6 py-8 text-center text-slate-400">
                      Loading...
                    </td>
                  </tr>
                ) : filteredBookings.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-6 py-8 text-center text-slate-400">
                      No bookings found
                    </td>
                  </tr>
                ) : (
                  filteredBookings.map((booking) => {
                    const latestPayment = booking.latest_payment;
                    const latestPaymentStatus = String(latestPayment?.payment_status || booking.payment_status);
                    return (
                    <tr key={booking.id} className="border-b border-slate-800 hover:bg-slate-800/30 transition-colors">
                      <td className="px-6 py-4">
                        <span className="font-mono text-orange-400">{booking.booking_reference}</span>
                      </td>
                      <td className="px-6 py-4">
                        <div>
                          <p className="text-white font-medium">{booking.passenger_name}</p>
                          <p className="text-slate-400 text-sm">{booking.passenger_phone}</p>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div>
                          <p className="text-white text-sm">{booking.trip_id?.slice(0, 8)}...</p>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-slate-300">
                        {booking.seat_numbers?.join(', ')}
                      </td>
                      <td className="px-6 py-4 text-white font-medium">
                        MMK {formatCurrency(booking.total_amount)}
                      </td>
                      <td className="px-6 py-4">
                        <div className="space-y-2">
                          <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium border ${paymentColors[latestPaymentStatus] || paymentColors.pending}`}>
                            {latestPaymentStatus.replaceAll('_', ' ')}
                          </span>
                          {latestPayment?.payment_method && (
                            <p className="text-xs text-slate-400">{latestPayment.payment_method}</p>
                          )}
                          {latestPayment?.transaction_ref && <p className="text-xs text-slate-400 break-all">Ref: {latestPayment.transaction_ref}</p>}
                          {latestPaymentStatus === 'under_review' && latestPayment?.transaction_ref && (
                            <div className="flex gap-2">
                              <button
                                onClick={() => verifyPayment(latestPayment.id, 'verified')}
                                disabled={reviewingPaymentId === latestPayment.id}
                                className="text-xs text-green-400 hover:text-green-300 disabled:opacity-50"
                              >
                                Approve
                              </button>
                              <button
                                onClick={() => {
                                  setRejectingPaymentId(latestPayment.id);
                                  setRejectionReason('');
                                  setActionError(null);
                                }}
                                disabled={reviewingPaymentId === latestPayment.id}
                                className="text-xs text-red-400 hover:text-red-300 disabled:opacity-50"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                          {rejectingPaymentId === latestPayment?.id && latestPayment && (
                            <div className="space-y-2">
                              <textarea
                                aria-label="Rejection reason"
                                value={rejectionReason}
                                onChange={(event) => setRejectionReason(event.target.value)}
                                maxLength={1000}
                                rows={2}
                                placeholder="Reason required"
                                className="w-full input-dark rounded-lg px-2 py-1 text-xs"
                              />
                              <button
                                onClick={() => verifyPayment(latestPayment.id, 'rejected')}
                                disabled={!rejectionReason.trim() || reviewingPaymentId === latestPayment.id}
                                className="text-xs text-red-300 disabled:opacity-50"
                              >
                                Confirm rejection
                              </button>
                            </div>
                          )}
                          {actionError && reviewingPaymentId === null && rejectingPaymentId === latestPayment?.id && (
                            <p role="alert" className="text-xs text-red-400">{actionError}</p>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-slate-400 text-sm">
                        {new Date(booking.created_at).toLocaleDateString()}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/admin/bookings/${booking.id}`}
                            className="p-2 text-slate-400 hover:text-white hover:bg-slate-700 rounded-lg transition-colors"
                          >
                            <Eye className="h-4 w-4" />
                          </Link>
                          {latestPayment?.id && (
                            <button
                              type="button"
                              onClick={() => void fetchPaymentDetails(latestPayment.id)}
                              aria-label={`View payment history for ${booking.booking_reference}`}
                              className="p-2 text-slate-400 hover:text-white hover:bg-slate-700 rounded-lg transition-colors"
                              title="Payment details and history"
                            >
                              <FileText className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
        {actionError && !rejectingPaymentId && <p role="alert" className="text-sm text-red-400">{actionError}</p>}
      </div>
      {(paymentDetails || detailsLoading || detailError) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Payment details">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-xl font-bold text-white">Payment review and history</h2>
              <button type="button" onClick={() => { setPaymentDetails(null); setDetailError(null); }} aria-label="Close payment details" className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            {detailsLoading && <p className="text-slate-300">Loading payment details…</p>}
            {detailError && <p role="alert" className="text-red-400">{detailError}</p>}
            {paymentDetails && (
              <div className="space-y-5">
                <dl className="grid gap-3 sm:grid-cols-2 text-sm">
                  <div><dt className="text-slate-400">Booking</dt><dd className="font-mono text-white">{paymentDetails.payment.booking_reference}</dd></div>
                  <div><dt className="text-slate-400">Passenger</dt><dd className="text-white">{paymentDetails.payment.passenger_name}</dd></div>
                  <div><dt className="text-slate-400">Method</dt><dd className="text-white">{paymentDetails.payment.payment_method || 'Manual payment'}</dd></div>
                  <div><dt className="text-slate-400">Transaction reference</dt><dd className="break-all text-white">{paymentDetails.payment.transaction_ref || '—'}</dd></div>
                  <div><dt className="text-slate-400">Submitted amount</dt><dd className="text-white">{paymentDetails.payment.currency} {formatCurrency(Number(paymentDetails.payment.amount))}</dd></div>
                  <div><dt className="text-slate-400">Booking total</dt><dd className="text-white">MMK {formatCurrency(Number(paymentDetails.payment.booking_amount))}</dd></div>
                  <div><dt className="text-slate-400">Status</dt><dd className="capitalize text-amber-300">{paymentDetails.payment.payment_status.replaceAll('_', ' ')}</dd></div>
                  <div><dt className="text-slate-400">Transfer time</dt><dd className="text-white">{paymentDetails.payment.transfer_at ? new Date(paymentDetails.payment.transfer_at).toLocaleString() : '—'}</dd></div>
                </dl>
                {Number(paymentDetails.payment.amount) !== Number(paymentDetails.payment.booking_amount) && (
                  <p role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
                    Submitted amount differs from the booking total. Verify the transfer amount before approval.
                  </p>
                )}
                {paymentDetails.payment.has_proof && (
                  <section>
                    <h3 className="mb-2 font-semibold text-white">Submitted proof</h3>
                    {paymentDetails.payment.proof_mime_type?.startsWith('image/') ? (
                      <Image
                        src={`/api/admin/payments/${encodeURIComponent(paymentDetails.payment.id)}/proof`}
                        alt="Customer-submitted payment proof"
                        width={640}
                        height={480}
                        unoptimized
                        className="max-h-96 rounded-lg border border-slate-700 object-contain"
                      />
                    ) : (
                      <a
                        href={`/api/admin/payments/${encodeURIComponent(paymentDetails.payment.id)}/proof`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-orange-300 underline"
                      >
                        Open {paymentDetails.payment.proof_file_name || 'payment proof'}
                      </a>
                    )}
                  </section>
                )}
                <section>
                  <h3 className="mb-2 font-semibold text-white">Transaction history</h3>
                  {paymentDetails.history.length === 0 ? (
                    <p className="text-sm text-slate-400">No review actions recorded yet.</p>
                  ) : (
                    <ol className="space-y-3">
                      {paymentDetails.history.map((item, index) => (
                        <li key={`${item.created_at}-${index}`} className="rounded-lg bg-slate-800/60 p-3 text-sm">
                          <p className="font-medium capitalize text-white">{item.action.replaceAll('_', ' ')}: {item.from_status || 'new'} → {item.to_status}</p>
                          <p className="text-slate-400">{new Date(item.created_at).toLocaleString()}</p>
                          {item.reason && <p className="mt-1 text-slate-300">{item.reason}</p>}
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              </div>
            )}
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
