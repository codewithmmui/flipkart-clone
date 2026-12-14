import { BadRequestException } from '@nestjs/common';
import { checkRules } from './admin.module';

const day = 86_400_000;
const now = new Date('2026-12-14T00:00:00Z');

describe('admin merchandising rules', () => {
  it('accepts a normal percentage coupon', () => {
    expect(() => checkRules('coupon', { type: 'PERCENT', value: 10, minOrder: 0, maxDiscount: 500, startsAt: now, endsAt: new Date(+now + day) })).not.toThrow();
  });
  it.each([
    ['a percentage over 100', { type: 'PERCENT', value: 150 }],
    ['a zero value', { type: 'FLAT', value: 0 }],
    ['a negative minimum order', { type: 'FLAT', value: 50, minOrder: -10 }],
    ['a negative maximum discount', { type: 'PERCENT', value: 10, maxDiscount: -1 }],
    ['a usage limit of 0', { type: 'FLAT', value: 50, usageLimit: 0 }],
    ['an end date before the start', { type: 'FLAT', value: 50, startsAt: now, endsAt: new Date(+now - day) }],
  ])('rejects a coupon with %s', (_label, record) => {
    expect(() => checkRules('coupon', record)).toThrow(BadRequestException);
  });
  it('rejects a flash sale that ends before it starts', () => {
    expect(() => checkRules('flashSale', { startsAt: now, endsAt: now })).toThrow(BadRequestException);
  });
  it('allows a flat coupon above 100 rupees', () => {
    expect(() => checkRules('coupon', { type: 'FLAT', value: 500 })).not.toThrow();
  });
});
