import { supabase } from '@/lib/supabase';
import type { RentContribution, RentPayment, RentSettings, RentShare, RentSummary } from '@/types/db';
import { must, rpc } from './rpc';

export const getRentSettings = async (roomId: string) =>
  (await must(supabase.from('rent_settings').select('*').eq('room_id', roomId).maybeSingle())) as RentSettings | null;
export const getRentSummary = (roomId: string, month: string) => rpc<RentSummary>('get_rent_summary', { p_room: roomId, p_month: month });
export const listRentShares = (roomId: string, month: string) => must(supabase.from('rent_shares').select('*').eq('room_id', roomId).eq('month', month)) as Promise<RentShare[]>;
export const listRentContributions = (roomId: string, month: string) =>
  must(supabase.from('rent_contributions').select('*').eq('room_id', roomId).eq('month', month).order('paid_on', { ascending: false })) as Promise<RentContribution[]>;
export const listRentPayments = (roomId: string, month: string) =>
  must(supabase.from('rent_payments').select('*').eq('room_id', roomId).eq('month', month).order('paid_on', { ascending: false })) as Promise<RentPayment[]>;
export const listRentHistory = (roomId: string) =>
  must(supabase.from('rent_payments').select('month, amount, status').eq('room_id', roomId).eq('status', 'confirmed').order('month', { ascending: false }).limit(500)) as Promise<{ month: string; amount: number; status: string }[]>;
export const saveRentSettings = (roomId: string, rent: string, dueDay: number, owner: string) => rpc('save_rent_settings', { p_room: roomId, p_rent: rent, p_due_day: dueDay, p_owner: owner });
export const splitRent = (roomId: string, month: string) => rpc('split_rent', { p_room: roomId, p_month: month });
export const setRentShare = (roomId: string, month: string, userId: string, amount: string) => rpc('set_rent_share', { p_room: roomId, p_month: month, p_user: userId, p_amount: amount });
export const recordRentContribution = (a: { roomId: string; month: string; userId: string; collectedBy: string; amount: string; paidOn: string; method: string; note: string; receipt: string | null; requestId: string }) =>
  rpc<string>('record_rent_contribution', { p_room: a.roomId, p_month: a.month, p_user: a.userId, p_collected_by: a.collectedBy, p_amount: a.amount, p_paid_on: a.paidOn, p_method: a.method, p_note: a.note || null, p_receipt: a.receipt, p_request_id: a.requestId });
export const recordRentPayment = (a: { roomId: string; month: string; paidBy: string; amount: string; paidOn: string; method: string; note: string; receipt: string | null; requestId: string }) =>
  rpc<string>('record_rent_payment', { p_room: a.roomId, p_month: a.month, p_paid_by: a.paidBy, p_amount: a.amount, p_paid_on: a.paidOn, p_method: a.method, p_note: a.note || null, p_receipt: a.receipt, p_request_id: a.requestId });
export const reverseRentRecord = (kind: 'contribution' | 'payment', id: string, reason: string) => rpc('reverse_rent_record', { p_kind: kind, p_id: id, p_reason: reason });
