import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateGrowth, isEligibleRevenueBooking } from '../lib/dashboard-metrics';

test('revenue excludes cancelled, failed, rejected, refunded, and expired bookings', () => {
  assert.equal(isEligibleRevenueBooking({ status: 'confirmed', payment_status: 'paid' }), true);
  assert.equal(isEligibleRevenueBooking({ status: 'confirmed', payment_status: 'verified' }), true);
  assert.equal(isEligibleRevenueBooking({ status: 'cancelled', payment_status: 'paid' }), false);
  assert.equal(isEligibleRevenueBooking({ status: 'confirmed', payment_status: 'failed' }), false);
  assert.equal(isEligibleRevenueBooking({ status: 'confirmed', payment_status: 'rejected' }), false);
  assert.equal(isEligibleRevenueBooking({ status: 'confirmed', payment_status: 'refunded' }), false);
  assert.equal(isEligibleRevenueBooking({ status: 'confirmed', payment_status: 'expired' }), false);
});

test('growth is unavailable when previous period is zero or invalid', () => {
  assert.equal(calculateGrowth(120, 100), 20);
  assert.equal(calculateGrowth(100, 120), -16.666666666666664);
  assert.equal(calculateGrowth(100, 0), null);
  assert.equal(calculateGrowth(100, Number.NaN), null);
});
