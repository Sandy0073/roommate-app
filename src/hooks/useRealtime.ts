import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

// table -> query groups to refresh
const MAP: Record<string, string[]> = {
  expenses: ['summary', 'expenses', 'reports', 'budgets', 'activity', 'history'],
  expense_receipts: ['expenses'],
  contributions: ['summary', 'contributions', 'reports', 'activity', 'history'],
  income_transactions: ['summary', 'income', 'reports', 'history'],
  fund_transactions: ['summary', 'history'],
  period_dues: ['summary', 'contributions'],
  monthly_periods: ['summary', 'contributions', 'periods', 'reports', 'history', 'expenses', 'income'],
  room_members: ['members', 'summary', 'contributions'],
  rent_settings: ['rent'], rent_shares: ['rent'], rent_contributions: ['rent'], rent_payments: ['rent'],
  budgets: ['budgets'], expense_categories: ['categories'], activity_logs: ['activity'], notifications: ['notifications'],
};

/** One realtime channel per room. Events are batched, so duplicates collapse into a single refetch. */
export function useRoomRealtime(roomId: string, userId: string, onNotification?: (n: { title: string; body: string | null }) => void) {
  const qc = useQueryClient();
  const [live, setLive] = useState(false);
  const cb = useRef(onNotification); cb.current = onNotification;

  useEffect(() => {
    const pending = new Set<string>(); let timer: ReturnType<typeof setTimeout> | undefined; let wasDown = false;
    const flush = () => { timer = undefined; pending.forEach((g) => qc.invalidateQueries({ queryKey: ['r', roomId, g] })); pending.clear(); };
    const touch = (table: string) => { (MAP[table] ?? []).forEach((g) => pending.add(g)); if (!timer) timer = setTimeout(flush, 200); };

    let ch = supabase.channel(`room:${roomId}:${userId}`);
    for (const table of Object.keys(MAP)) {
      const filter = table === 'notifications' ? `user_id=eq.${userId}` : `room_id=eq.${roomId}`;
      ch = ch.on('postgres_changes', { event: '*', schema: 'public', table, filter }, (payload) => {
        touch(table);
        if (table === 'notifications' && payload.eventType === 'INSERT') {
          const n = payload.new as { room_id: string; title: string; body: string | null };
          if (n.room_id === roomId) cb.current?.({ title: n.title, body: n.body });
        }
      });
    }
    ch.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        setLive(true);
        if (wasDown) qc.invalidateQueries({ queryKey: ['r', roomId] }); // catch up on anything missed while disconnected
        wasDown = false;
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') { setLive(false); wasDown = true; }
    });
    const onOnline = () => qc.invalidateQueries({ queryKey: ['r', roomId] });
    window.addEventListener('online', onOnline);
    return () => { window.removeEventListener('online', onOnline); if (timer) clearTimeout(timer); supabase.removeChannel(ch); setLive(false); };
  }, [roomId, userId, qc]);
  return live;
}
