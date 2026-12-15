import { supabase } from '@/lib/supabase';
import type { Category, Invitation, Member, Room, Role } from '@/types/db';
import { must, rpc } from './rpc';

export interface MyRoom { role: Role; room: Room }
export async function fetchMyRooms(userId: string): Promise<MyRoom[]> {
  const rows = await must(supabase.from('room_members').select('role, room:rooms(*)').eq('user_id', userId).eq('status', 'active'));
  return (rows as unknown as MyRoom[]).filter((r) => r.room && r.room.status === 'active');
}
export const fetchMembers = (roomId: string) =>
  must(supabase.from('room_members').select('*, profile:profiles(id, full_name, email, phone)').eq('room_id', roomId).order('joined_at')) as Promise<Member[]>;
export const fetchCategories = (roomId: string) =>
  must(supabase.from('expense_categories').select('*').or(`room_id.is.null,room_id.eq.${roomId}`).eq('is_active', true).order('sort_order').order('name')) as Promise<Category[]>;
export const createRoom = (a: { name: string; description: string; contribution: string; currency: string }) =>
  rpc<string>('create_room', { p_name: a.name, p_description: a.description || null, p_contribution: a.contribution, p_currency: a.currency });
export const joinRoom = (code: string) => rpc<{ ok: boolean; room_id?: string; error?: string }>('join_room', { p_code: code });
export const updateRoom = (a: { roomId: string; name: string; description: string; contribution: string; allowMemberIncome: boolean; applyToCurrent: boolean }) =>
  rpc('update_room', { p_room: a.roomId, p_name: a.name, p_description: a.description, p_contribution: a.contribution, p_allow_member_income: a.allowMemberIncome, p_apply_to_current: a.applyToCurrent });
export const openCurrentPeriod = (roomId: string) => rpc<string>('open_current_period', { p_room: roomId });
export const createInvitation = (roomId: string, email: string | null, days: number, maxUses: number) =>
  rpc<string>('create_invitation', { p_room: roomId, p_email: email, p_days: days, p_max_uses: maxUses });
export const revokeInvitation = (id: string) => rpc('revoke_invitation', { p_invitation: id });
export const fetchInvitations = (roomId: string) =>
  must(supabase.from('room_invitations').select('*').eq('room_id', roomId).is('revoked_at', null).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false })) as Promise<Invitation[]>;
export const addMemberByEmail = (roomId: string, email: string) => rpc('add_member_by_email', { p_room: roomId, p_email: email });
export const updateMember = (roomId: string, userId: string, role: Role, status: 'active' | 'inactive') =>
  rpc('update_member', { p_room: roomId, p_user: userId, p_role: role, p_status: status });
export const addCategory = (roomId: string, name: string) => rpc<string>('add_category', { p_room: roomId, p_name: name });
export async function updateProfile(userId: string, fullName: string, phone: string) {
  const { error } = await supabase.from('profiles').update({ full_name: fullName.trim(), phone: phone.trim() || null, updated_at: new Date().toISOString() }).eq('id', userId);
  if (error) throw error;
}
