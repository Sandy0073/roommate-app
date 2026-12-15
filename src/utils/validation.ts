import { z } from 'zod';

// Amounts stay strings in forms (no float parsing) and are sent to PostgreSQL as exact numerics.
export const amountSchema = z.string().trim()
  .regex(/^\d{1,8}(\.\d{1,2})?$/, 'Enter an amount like 850 or 850.50')
  .refine((v) => Number(v) > 0, 'Amount must be greater than zero');
export const amountOrZeroSchema = z.string().trim().regex(/^\d{1,8}(\.\d{1,2})?$/, 'Enter a valid amount');
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date');
export const methodSchema = z.enum(['cash', 'upi', 'bank_transfer', 'other']);
export const passwordSchema = z.string().min(8, 'At least 8 characters').max(72, 'At most 72 characters');
