import { supabase } from '@/lib/supabase';
import { uuid } from '@/lib/format';
import type { Expense } from '@/types/db';
import { must, rpc } from './rpc';

export interface ExpenseFilters { search: string; from: string; to: string; categoryId: string; memberId: string; status: 'confirmed' | 'reversed' | 'all' }
export const emptyExpenseFilters: ExpenseFilters = { search: '', from: '', to: '', categoryId: '', memberId: '', status: 'confirmed' };

export async function listExpenses(roomId: string, f: ExpenseFilters, limit: number): Promise<Expense[]> {
  let q = supabase.from('expenses').select('*, category:expense_categories(name), receipts:expense_receipts(*)').eq('room_id', roomId);
  if (f.status !== 'all') q = q.eq('status', f.status);
  if (f.from) q = q.gte('expense_date', f.from);
  if (f.to) q = q.lte('expense_date', f.to);
  if (f.categoryId) q = q.eq('category_id', f.categoryId);
  if (f.memberId) q = q.or(`paid_by.eq.${f.memberId},created_by.eq.${f.memberId}`);
  const s = f.search.trim().replace(/[%,()*\\]/g, ' ');
  if (s) q = q.or(`title.ilike.%${s}%,description.ilike.%${s}%,notes.ilike.%${s}%`);
  return must(q.order('expense_date', { ascending: false }).order('created_at', { ascending: false }).limit(limit)) as Promise<Expense[]>;
}

export interface ExpenseInput {
  roomId: string; title: string; amount: string; categoryId: string; date: string; paidBy: string; method: string;
  description?: string; notes?: string; requestId: string;
}
export const addExpense = (a: ExpenseInput) => rpc<string>('add_expense', {
  p_room: a.roomId, p_title: a.title, p_amount: a.amount, p_category: a.categoryId, p_date: a.date, p_paid_by: a.paidBy, p_method: a.method,
  p_description: a.description || null, p_notes: a.notes || null, p_request_id: a.requestId,
});
export const updateExpense = (id: string, a: Omit<ExpenseInput, 'roomId' | 'requestId'>, expectedUpdatedAt: string) => rpc('update_expense', {
  p_id: id, p_title: a.title, p_amount: a.amount, p_category: a.categoryId, p_date: a.date, p_paid_by: a.paidBy, p_method: a.method,
  p_description: a.description || null, p_notes: a.notes || null, p_expected_updated_at: expectedUpdatedAt,
});
export const reverseExpense = (id: string, reason: string) => rpc('reverse_expense', { p_id: id, p_reason: reason });

export const ALLOWED_RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
export function validateReceipt(file: File): string | null {
  if (!ALLOWED_RECEIPT_TYPES.includes(file.type)) return 'Receipts must be JPG, PNG, WebP or PDF files.';
  if (file.size > MAX_RECEIPT_BYTES) return 'Receipts must be 5 MB or smaller.';
  return null;
}
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
export async function uploadFile(path: string, file: File) {
  const { error } = await supabase.storage.from('receipts').upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
}
export async function uploadExpenseReceipt(roomId: string, expenseId: string, file: File) {
  const err = validateReceipt(file); if (err) throw new Error(err);
  const path = `${roomId}/expenses/${expenseId}/${uuid()}.${EXT[file.type]}`;
  await uploadFile(path, file);
  await rpc('add_expense_receipt', { p_expense: expenseId, p_path: path, p_name: file.name, p_mime: file.type, p_size: file.size });
}
export async function uploadRentReceipt(roomId: string, file: File): Promise<string> {
  const err = validateReceipt(file); if (err) throw new Error(err);
  const path = `${roomId}/rent/${uuid()}.${EXT[file.type]}`;
  await uploadFile(path, file);
  return path;
}
export async function signedReceiptUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from('receipts').createSignedUrl(path, 300);
  if (error) throw error;
  return data.signedUrl;
}
