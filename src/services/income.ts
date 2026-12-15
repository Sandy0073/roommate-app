import { supabase } from '@/lib/supabase';
import type { Income } from '@/types/db';
import { must, rpc } from './rpc';

export const listIncome = (roomId: string, from: string, to: string) =>
  must(supabase.from('income_transactions').select('*').eq('room_id', roomId).gte('income_date', from).lte('income_date', to).order('income_date', { ascending: false }).order('created_at', { ascending: false }).limit(500)) as Promise<Income[]>;
export const addIncome = (a: { roomId: string; title: string; amount: string; category: string; date: string; receivedBy: string; method: string; description: string; requestId: string }) =>
  rpc<string>('add_income', { p_room: a.roomId, p_title: a.title, p_amount: a.amount, p_category: a.category, p_date: a.date, p_received_by: a.receivedBy, p_method: a.method, p_description: a.description || null, p_request_id: a.requestId });
export const reverseIncome = (id: string, reason: string) => rpc('reverse_income', { p_id: id, p_reason: reason });
