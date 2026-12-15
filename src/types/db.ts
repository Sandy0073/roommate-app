export type Role = 'admin' | 'member';
export type PayMethod = 'cash' | 'upi' | 'bank_transfer' | 'other';
export const PAY_METHODS: { value: PayMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' }, { value: 'upi', label: 'UPI' },
  { value: 'bank_transfer', label: 'Bank transfer' }, { value: 'other', label: 'Other' },
];
export const INCOME_CATEGORIES = [
  { value: 'refund', label: 'Refund' }, { value: 'cashback', label: 'Cashback' },
  { value: 'shared_income', label: 'Shared income' }, { value: 'returned_deposit', label: 'Returned deposit' },
  { value: 'other', label: 'Other' },
] as const;

export interface Profile { id: string; full_name: string; email: string; phone: string | null }
export interface Room {
  id: string; name: string; description: string | null; code: string; created_by: string; created_at: string;
  monthly_contribution: number; currency: string; timezone: string; allow_member_income: boolean; status: string;
}
export interface Member {
  id: string; room_id: string; user_id: string; role: Role; status: 'active' | 'inactive'; joined_at: string; left_at: string | null;
  profile: Profile | null;
}
export interface Category { id: string; room_id: string | null; name: string; is_active: boolean; sort_order: number }
export interface Receipt { id: string; storage_path: string; file_name: string; mime_type: string; size_bytes: number; created_at: string }
export interface Expense {
  id: string; room_id: string; period_id: string; title: string; amount: number; category_id: string; expense_date: string;
  paid_by: string; payment_method: PayMethod; description: string | null; notes: string | null; status: 'confirmed' | 'reversed';
  reversed_by: string | null; reversed_at: string | null; reversal_reason: string | null;
  created_by: string; created_at: string; updated_by: string | null; updated_at: string;
  category: { name: string } | null; receipts: Receipt[];
}
export interface Contribution {
  id: string; room_id: string; period_id: string; posted_period_id: string; user_id: string; amount: number; paid_on: string;
  payment_method: PayMethod; note: string | null; status: 'pending' | 'confirmed' | 'reversed'; status_reason: string | null;
  created_by: string; created_at: string; updated_at: string;
}
export interface Income {
  id: string; room_id: string; title: string; amount: number; category: string; income_date: string; description: string | null;
  received_by: string; payment_method: PayMethod; status: 'confirmed' | 'reversed'; status_reason: string | null;
  created_by: string; created_at: string; updated_at: string;
}
export interface MemberDue { user_id: string; expected: number; paid: number; awaiting: number; pending: number; status: 'paid' | 'partial' | 'pending' }
export interface Summary {
  period_id: string | null; month: string; status: 'open' | 'closed'; opening_balance: number; contributions: number; other_income: number;
  expenses: number; available_balance: number; expected_contributions: number; paid_towards_dues: number; pending_contributions: number;
  members: MemberDue[]; categories: { category_id: string; name: string; total: number }[];
  closing_balance: number | null; carry_forward: number | null; unallocated: number | null; closed_by: string | null; closed_at: string | null;
  reopen_reason: string | null; unclosed_previous: { month: string; balance: number } | null; is_first_period: boolean;
}
export interface PeriodRow {
  id: string; month: string; status: 'open' | 'closed'; opening_balance: number; contribution_amount: number;
  closing_balance: number | null; carry_forward: number | null; unallocated: number | null; closed_by: string | null; closed_at: string | null;
  reopened_by: string | null; reopened_at: string | null; reopen_reason: string | null; closing_report: Summary | null;
}
export interface BalanceHistoryRow {
  month: string; status: string; opening_balance: number; contributions: number; other_income: number; expenses: number;
  closing_balance: number; carry_forward: number | null; unallocated: number | null; expected_contributions: number; paid_towards_dues: number;
}
export interface Budget { id: string; category_id: string; month: string; amount: number }
export interface Invitation { id: string; code: string; email: string | null; created_at: string; expires_at: string; max_uses: number; uses: number; revoked_at: string | null }
export interface AppNotification { id: string; room_id: string; type: string; title: string; body: string | null; read_at: string | null; created_at: string; actor_id: string | null }
export interface ActivityLog { id: number; room_id: string; actor_id: string | null; action: string; entity_type: string; entity_id: string | null; old_values: Record<string, unknown> | null; new_values: Record<string, unknown> | null; created_at: string }
export interface RentSettings { room_id: string; monthly_rent: number; due_day: number; owner_name: string | null }
export interface RentShare { id: string; user_id: string; month: string; share_amount: number }
export interface RentContribution { id: string; month: string; user_id: string; collected_by: string; amount: number; paid_on: string; payment_method: PayMethod; note: string | null; receipt_path: string | null; status: 'confirmed' | 'reversed'; status_reason: string | null; created_by: string; created_at: string }
export interface RentPayment { id: string; month: string; paid_by: string; amount: number; paid_on: string; payment_method: PayMethod; note: string | null; receipt_path: string | null; status: 'confirmed' | 'reversed'; status_reason: string | null; created_by: string; created_at: string }
export interface RentSummary {
  month: string; monthly_rent: number; total_shares: number; paid_to_owner: number; owner_pending: number; collected: number; pending_from_members: number;
  members: { user_id: string; share: number; settled: number; pending: number; holding: number; owed_back: number }[];
}
