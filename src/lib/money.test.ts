import { describe, expect, it } from 'vitest';
import { addMonths, formatMoney, monthStart, percent, todayIn } from './format';
import { amountSchema } from '../utils/validation';

describe('formatMoney', () => {
  it('formats INR with Indian grouping', () => { expect(formatMoney(150000)).toBe('₹1,50,000'); });
  it('keeps paise only when present', () => { expect(formatMoney(850)).toBe('₹850'); expect(formatMoney(850.5)).toBe('₹850.50'); });
  it('handles negatives and zero', () => { expect(formatMoney(-20)).toBe('-₹20'); expect(formatMoney(0)).toBe('₹0'); });
});
describe('dates', () => {
  it('adds months across years without timezone drift', () => { expect(addMonths('2026-12-01', 1)).toBe('2027-01-01'); expect(addMonths('2026-01-01', -1)).toBe('2025-12-01'); });
  it('month start', () => { expect(monthStart('2026-03-17')).toBe('2026-03-01'); });
  it('todayIn returns ISO date', () => { expect(todayIn('Asia/Kolkata')).toMatch(/^\d{4}-\d{2}-\d{2}$/); });
});
describe('percent', () => { it('clamps', () => { expect(percent(50, 100)).toBe(50); expect(percent(5, 0)).toBe(0); expect(percent(300, 100)).toBe(100); }); });
describe('amountSchema', () => {
  it('accepts up to 2 decimals', () => { expect(amountSchema.safeParse('850.25').success).toBe(true); });
  it('rejects 3 decimals, zero, negative, text', () => {
    for (const v of ['1.234', '0', '-5', 'abc', '', '1e3']) expect(amountSchema.safeParse(v).success).toBe(false);
  });
});
