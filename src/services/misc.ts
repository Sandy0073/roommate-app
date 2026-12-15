import { supabase } from '@/lib/supabase';
import type { ActivityLog, AppNotification, Budget } from '@/types/db';
import { must, rpc } from './rpc';

export const listBudgets = (roomId: string) => must(supabase.from('budgets').select('*').eq('room_id', roomId).order('month', { ascending: false })) as Promise<Budget[]>;
export const setBudget = (roomId: string, categoryId: string, month: string, amount: string) => rpc('set_budget', { p_room: roomId, p_category: categoryId, p_month: month, p_amount: amount });
export const listNotifications = (roomId: string, limit = 50) =>
  must(supabase.from('notifications').select('*').eq('room_id', roomId).order('created_at', { ascending: false }).limit(limit)) as Promise<AppNotification[]>;
export const markNotificationsRead = (roomId: string, id: string | null = null) => rpc('mark_notifications_read', { p_room: roomId, p_id: id });
export const listActivity = (roomId: string, limit: number, entity?: string) => {
  let q = supabase.from('activity_logs').select('*').eq('room_id', roomId);
  if (entity) q = q.eq('entity_type', entity);
  return must(q.order('created_at', { ascending: false }).limit(limit)) as Promise<ActivityLog[]>;
};
