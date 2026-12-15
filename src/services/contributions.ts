import { supabase } from '@/lib/supabase';
import type { Contribution } from '@/types/db';
import { must, rpc } from './rpc';

export const listContributions = (roomId: string, periodId: string) =>
  must(supabase.from('contributions').select('*').eq('room_id', roomId).eq('period_id', periodId).order('paid_on', { ascending: false }).order('created_at', { ascending: false })) as Promise<Contribution[]>;
export const listAllContributions = (roomId: string, from: string, to: string) =>
  must(supabase.from('contributions').select('*').eq('room_id', roomId).gte('paid_on', from).lte('paid_on', to).order('paid_on', { ascending: false }).limit(2000)) as Promise<Contribution[]>;
export const recordContribution = (a: { roomId: string; userId: string; month: string; amount: string; paidOn: string; method: string; note: string; requestId: string }) =>
  rpc<string>('record_contribution', { p_room: a.roomId, p_user: a.userId, p_month: a.month, p_amount: a.amount, p_paid_on: a.paidOn, p_method: a.method, p_note: a.note || null, p_request_id: a.requestId });
export const confirmContribution = (id: string) => rpc('confirm_contribution', { p_id: id });
export const correctContribution = (id: string, amount: string, reason: string) => rpc('correct_contribution', { p_id: id, p_amount: amount, p_reason: reason });
export const reverseContribution = (id: string, reason: string) => rpc('reverse_contribution', { p_id: id, p_reason: reason });
export const setMemberDue = (periodId: string, userId: string, amount: string) => rpc('set_member_due', { p_period: periodId, p_user: userId, p_amount: amount });
export const sendReminders = (roomId: string) => rpc<number>('send_contribution_reminders', { p_room: roomId });
