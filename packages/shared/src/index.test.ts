import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeTotals, couponDiscount, emi, discountPct, formatINR } from './index';

test('free delivery above threshold', () => {
  const t = computeTotals([{ mrp: 1000, price: 600, quantity: 1 }]);
  assert.equal(t.deliveryFee, 0);
  assert.equal(t.total, 607);
  assert.equal(t.discount, 400);
});
test('delivery fee below threshold', () => {
  const t = computeTotals([{ mrp: 300, price: 200, quantity: 2 }]);
  assert.equal(t.deliveryFee, 40);
  assert.equal(t.total, 400 + 40 + 7);
});
test('percent coupon is capped', () => {
  assert.equal(couponDiscount({ type: 'PERCENT', value: 10, maxDiscount: 150, minOrder: 500 }, 5000), 150);
  assert.equal(couponDiscount({ type: 'PERCENT', value: 10, maxDiscount: 150, minOrder: 500 }, 400), 0);
});
test('emi and formatting', () => {
  assert.equal(emi(12000, 0, 6), 2000);
  assert.ok(emi(12000, 15, 6) > 2000);
  assert.equal(discountPct(1000, 750), 25);
  assert.equal(formatINR(104999), '₹1,04,999');
});
