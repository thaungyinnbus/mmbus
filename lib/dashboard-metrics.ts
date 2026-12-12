export type EligibleBooking = {
  status: string;
  payment_status: string;
};

export const DASHBOARD_BOOKING_STATUSES = ['pending', 'confirmed'] as const;
export const DASHBOARD_PAID_STATUSES = ['paid', 'verified'] as const;
export const DASHBOARD_FAILED_PAYMENT_STATUSES = ['failed', 'rejected', 'expired'] as const;
export const DASHBOARD_COMPLETED_REFUND_STATUS = 'completed';

const sqlList = (values: readonly string[]) => values.map((value) => `'${value}'`).join(', ');

export function isEligibleRevenueBooking(booking: EligibleBooking): boolean {
  return booking.status === 'confirmed'
    && DASHBOARD_PAID_STATUSES.includes(booking.payment_status as (typeof DASHBOARD_PAID_STATUSES)[number]);
}

export function calculateNetAmount(amount: number, refundedAmount: number): number {
  return Math.max(amount - refundedAmount, 0);
}

export function calculateNetCommission(
  commission: number,
  amount: number,
  refundedAmount: number,
): number {
  return amount > 0 ? commission * calculateNetAmount(amount, refundedAmount) / amount : 0;
}

export function dashboardBookingFilterSql(alias: string): string {
  return `${alias}.status IN (${sqlList(DASHBOARD_BOOKING_STATUSES)}) AND ${alias}.payment_status NOT IN (${sqlList(DASHBOARD_FAILED_PAYMENT_STATUSES)})`;
}

export function dashboardPaidBookingFilterSql(alias: string): string {
  return `${alias}.status = 'confirmed' AND ${alias}.payment_status IN (${sqlList(DASHBOARD_PAID_STATUSES)})`;
}

export function dashboardTodayStartSql(): string {
  return "(date_trunc('day', now() AT TIME ZONE 'Asia/Yangon') AT TIME ZONE 'Asia/Yangon')";
}

export function dashboardNetAmountSql(amount: string, refunds: string): string {
  return `GREATEST(${amount} - COALESCE(${refunds}, 0), 0)`;
}

export function dashboardNetCommissionSql(
  commission: string,
  amount: string,
  refunds: string,
): string {
  const netAmount = dashboardNetAmountSql(amount, refunds);
  return `CASE WHEN ${amount} > 0 THEN COALESCE(${commission}, 0) * (${netAmount}) / ${amount} ELSE 0 END`;
}
