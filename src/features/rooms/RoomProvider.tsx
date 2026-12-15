import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchCategories, fetchMembers, fetchMyRooms, openCurrentPeriod } from '@/services/rooms';
import { useAuth } from '@/features/auth/AuthProvider';
import type { Category, Member, Role, Room } from '@/types/db';
import { todayIn, monthStart } from '@/lib/format';

interface RoomCtx {
  room: Room; role: Role; isAdmin: boolean; userId: string; rooms: { room: Room; role: Role }[]; switchRoom: (id: string) => void;
  members: Member[]; activeMembers: Member[]; categories: Category[]; nameOf: (id: string | null | undefined) => string;
  today: string; thisMonth: string;
}
const Ctx = createContext<RoomCtx | null>(null);
const KEY = 'roommate.currentRoom'; // harmless UI preference only

export function useMyRooms() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['my-rooms', user?.id], queryFn: () => fetchMyRooms(user!.id), enabled: !!user });
}

export function RoomProvider({ children, fallback, empty }: { children: ReactNode; fallback: ReactNode; empty: ReactNode }) {
  const { user } = useAuth();
  const rooms = useMyRooms();
  const [chosen, setChosen] = useState<string | null>(() => { try { return localStorage.getItem(KEY); } catch { return null; } });
  const current = rooms.data?.find((r) => r.room.id === chosen) ?? rooms.data?.[0];
  const roomId = current?.room.id;
  const members = useQuery({ queryKey: ['r', roomId, 'members'], queryFn: () => fetchMembers(roomId!), enabled: !!roomId });
  const cats = useQuery({ queryKey: ['r', roomId, 'categories'], queryFn: () => fetchCategories(roomId!), enabled: !!roomId });
  // Make sure the current month (and each member's due) exists. Idempotent on the server.
  const opened = useQuery({ queryKey: ['r', roomId, 'open-period'], queryFn: () => openCurrentPeriod(roomId!), enabled: !!roomId, staleTime: 6 * 3600_000 });

  useEffect(() => { if (roomId) { try { localStorage.setItem(KEY, roomId); } catch { /* ignore */ } } }, [roomId]);

  const value = useMemo<RoomCtx | null>(() => {
    if (!current || !members.data || !cats.data || !user) return null;
    const map = new Map(members.data.map((m) => [m.user_id, m.profile?.full_name || m.profile?.email?.split('@')[0] || 'Member']));
    const today = todayIn(current.room.timezone);
    return {
      room: current.room, role: current.role, isAdmin: current.role === 'admin', userId: user.id, rooms: rooms.data!,
      switchRoom: (id) => setChosen(id), members: members.data, activeMembers: members.data.filter((m) => m.status === 'active'),
      categories: cats.data, nameOf: (id) => (id ? map.get(id) ?? 'Former member' : 'System'), today, thisMonth: monthStart(today),
    };
  }, [current, members.data, cats.data, user, rooms.data]);

  if (rooms.isLoading) return <>{fallback}</>;
  if (rooms.isError) return <>{empty}</>;
  if (!rooms.data?.length) return <>{empty}</>;
  if (!value || opened.isLoading) return <>{fallback}</>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useRoom(): RoomCtx { const c = useContext(Ctx); if (!c) throw new Error('RoomProvider missing'); return c; }
