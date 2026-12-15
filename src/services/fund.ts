import { supabase } from '@/lib/supabase';
import type { BalanceHistoryRow, PeriodRow, Summary } from '@/types/db';
import { must, rpc } from './rpc';

export const getSummary = (roomId: string, month: string) => rpc<Summary>('get_period_summary', { p_room: roomId, p_month: month });
export const getBalanceHistory = (roomId: string, from: string, to: string) => rpc<BalanceHistoryRow[]>('get_balance_history', { p_room: roomId, p_from: from, p_to: to });
export const listPeriods = (roomId: string) =>
  must(supabase.from('monthly_periods').select('*').eq('room_id', roomId).order('month', { ascending: false })) as Promise<PeriodRow[]>;
export const closeMonth = (roomId: string, month: string, mode: 'full' | 'custom' | 'none', amount: string | null, expectedBalance: number) =>
  rpc('close_month', { p_room: roomId, p_month: month, p_mode: mode, p_amount: amount, p_expected_balance: expectedBalance });
export const reopenMonth = (periodId: string, reason: string) => rpc('reopen_month', { p_period: periodId, p_reason: reason });
export const setOpeningBalance = (periodId: string, amount: string) => rpc('set_opening_balance', { p_period: periodId, p_amount: amount });
export interface ExpenseReport {
  total: number; count: number; by_category: { name: string; total: number; count: number }[];
  by_member: { user_id: string; paid_expenses: number; expenses_added: number; contributed: number }[];
}
export const getExpenseReport = (roomId: string, from: string, to: string) => rpc<ExpenseReport>('get_expense_report', { p_room: roomId, p_from: from, p_to: to });
