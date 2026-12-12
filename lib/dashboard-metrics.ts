export type EligibleBooking = {
  status: string;
  payment_status: string;
};

export function isEligibleRevenueBooking(booking: EligibleBooking): boolean {
  return booking.status !== 'cancelled'
    && !['failed', 'rejected', 'refunded', 'expired'].includes(booking.payment_status);
}

export function calculateGrowth(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}
