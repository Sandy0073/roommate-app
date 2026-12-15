-- Row Level Security, privileges, storage and realtime.

-- Clients get read access (filtered by RLS) only; all writes go through RPCs.
revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
grant update (full_name, phone, updated_at) on public.profiles to authenticated;

revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_member(uuid), private.is_admin(uuid), private.shares_room(uuid), private.safe_uuid(text) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['profiles','rooms','room_members','membership_history','room_invitations','monthly_periods',
    'period_dues','expense_categories','expenses','expense_receipts','contributions','income_transactions','fund_transactions',
    'rent_settings','rent_shares','rent_contributions','rent_payments','budgets','notifications','activity_logs'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
  foreach t in array array['room_members','membership_history','monthly_periods','period_dues','expenses','expense_receipts',
    'contributions','income_transactions','fund_transactions','rent_settings','rent_shares','rent_contributions',
    'rent_payments','budgets','activity_logs'] loop
    execute format('create policy member_read on public.%I for select to authenticated using (private.is_member(room_id))', t);
  end loop;
end $$;
alter table private.join_attempts enable row level security;

create policy member_read on public.rooms for select to authenticated using (private.is_member(id));
create policy admin_read on public.room_invitations for select to authenticated using (private.is_admin(room_id));
create policy read_categories on public.expense_categories for select to authenticated using (room_id is null or private.is_member(room_id));
create policy read_profiles on public.profiles for select to authenticated using (id = auth.uid() or private.shares_room(id));
create policy update_own_profile on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy read_own on public.notifications for select to authenticated using (user_id = auth.uid() and private.is_member(room_id));

-- Private receipt bucket. Object path: <room_id>/expenses/<expense_id>/<file> or <room_id>/rent/<file>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts','receipts', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;

create policy receipts_read on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and private.is_member(private.safe_uuid((storage.foldername(name))[1])));
create policy receipts_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and private.is_member(private.safe_uuid((storage.foldername(name))[1])));
-- No update or delete policies: receipts are financial evidence and cannot be replaced.

alter publication supabase_realtime add table
  public.rooms, public.room_members, public.monthly_periods, public.period_dues, public.expenses, public.expense_receipts,
  public.contributions, public.income_transactions, public.fund_transactions, public.rent_settings, public.rent_shares,
  public.rent_contributions, public.rent_payments, public.budgets, public.notifications, public.activity_logs, public.expense_categories;
