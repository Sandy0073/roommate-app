-- Public RPC API. Every mutation of room data goes through these functions, which
-- re-check authorization from auth.uid(); client-supplied ids are never trusted.

create function private.new_code(p_len int) returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
           (get_byte(decode(replace(gen_random_uuid()::text,'-',''),'hex'), 0) % 32) + 1, 1), '')
  from generate_series(1, p_len);
$$;

------------------------------------------------------------------ rooms & members
create function private.add_membership(p_room uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_month date; v_period public.monthly_periods;
begin
  insert into public.room_members (room_id, user_id) values (p_room, p_user)
  on conflict (room_id, user_id) do update set status = 'active', left_at = null, role = 'member';
  v_month := date_trunc('month', private.today(p_room))::date;
  -- Create the current period if possible, then make sure the newcomer has a due.
  select * into v_period from public.monthly_periods where room_id = p_room and month = v_month;
  if not found then v_period := private.ensure_period(p_room, v_month); end if;
  if v_period.status = 'open' then
    insert into public.period_dues (room_id, period_id, user_id, expected_amount)
    values (p_room, v_period.id, p_user, v_period.contribution_amount)
    on conflict (period_id, user_id) do nothing;
  end if;
end $$;

create function public.create_room(p_name text, p_description text default null,
  p_contribution numeric default 800, p_currency text default 'INR', p_timezone text default 'Asia/Kolkata')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_room uuid; v_code text;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode='42501'; end if;
  perform private.check_amount(p_contribution, true);
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then raise exception 'Unknown time zone'; end if;
  if (select count(*) from public.rooms where created_by = auth.uid() and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Room creation limit reached. Try again tomorrow';
  end if;
  loop
    v_code := private.new_code(8);
    exit when not exists (select 1 from public.rooms where code = v_code);
  end loop;
  insert into public.rooms (name, description, code, created_by, monthly_contribution, currency, timezone)
  values (trim(p_name), nullif(trim(p_description),''), v_code, auth.uid(), p_contribution, upper(p_currency), p_timezone)
  returning id into v_room;
  insert into public.room_members (room_id, user_id, role) values (v_room, auth.uid(), 'admin');
  perform private.ensure_period(v_room, private.today(v_room));
  return v_room;
end $$;

create function public.update_room(p_room uuid, p_name text, p_description text, p_contribution numeric,
  p_allow_member_income boolean, p_apply_to_current boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare v_period public.monthly_periods;
begin
  perform private.require_admin(p_room);
  perform private.check_amount(p_contribution, true);
  update public.rooms set name = trim(p_name), description = nullif(trim(p_description),''),
    monthly_contribution = p_contribution, allow_member_income = p_allow_member_income, updated_at = now()
  where id = p_room;
  if p_apply_to_current then
    select * into v_period from public.monthly_periods
      where room_id = p_room and month = date_trunc('month', private.today(p_room))::date and status = 'open' for update;
    if found then
      -- Only members still on the old default are updated; custom dues are kept.
      update public.period_dues set expected_amount = p_contribution, updated_at = now()
        where period_id = v_period.id and expected_amount = v_period.contribution_amount;
      update public.monthly_periods set contribution_amount = p_contribution where id = v_period.id;
    end if;
  end if;
end $$;

create function public.create_invitation(p_room uuid, p_email text default null, p_days int default 7, p_max_uses int default 1)
returns text language plpgsql security definer set search_path = '' as $$
declare v_code text;
begin
  perform private.require_admin(p_room);
  if p_days not between 1 and 30 then raise exception 'Validity must be 1 to 30 days'; end if;
  loop
    v_code := private.new_code(10);
    exit when not exists (select 1 from public.room_invitations where code = v_code);
  end loop;
  insert into public.room_invitations (room_id, code, email, created_by, expires_at, max_uses)
  values (p_room, v_code, lower(nullif(trim(p_email),'')), auth.uid(), now() + make_interval(days => p_days),
          case when nullif(trim(p_email),'') is null then p_max_uses else 1 end);
  return v_code;
end $$;

create function public.revoke_invitation(p_invitation uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_room uuid;
begin
  select room_id into v_room from public.room_invitations where id = p_invitation;
  perform private.require_admin(v_room);
  update public.room_invitations set revoked_at = now() where id = p_invitation;
end $$;

-- Returns {ok, room_id | error}. Failures do not raise, so the attempt counter persists.
create function public.join_room(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.room_invitations; v_email text;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode='42501'; end if;
  if (select count(*) from private.join_attempts where user_id = auth.uid() and attempted_at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('ok', false, 'error', 'Too many attempts. Please try again later');
  end if;
  select lower(email) into v_email from public.profiles where id = auth.uid();
  select * into v from public.room_invitations where code = upper(trim(p_code)) for update;
  if not found or v.revoked_at is not null or v.expires_at < now() or v.uses >= v.max_uses
     or (v.email is not null and v.email <> v_email) then
    insert into private.join_attempts (user_id) values (auth.uid());
    return jsonb_build_object('ok', false, 'error', 'This invitation code is invalid or has expired');
  end if;
  if exists (select 1 from public.room_members where room_id = v.room_id and user_id = auth.uid() and status = 'active') then
    return jsonb_build_object('ok', true, 'room_id', v.room_id);
  end if;
  perform private.add_membership(v.room_id, auth.uid());
  update public.room_invitations set uses = uses + 1 where id = v.id;
  return jsonb_build_object('ok', true, 'room_id', v.room_id);
end $$;

create function public.add_member_by_email(p_room uuid, p_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  perform private.require_admin(p_room);
  select id into v_user from public.profiles where lower(email) = lower(trim(p_email));
  if v_user is null then raise exception 'No account uses that email. Send an invitation code instead'; end if;
  if exists (select 1 from public.room_members where room_id = p_room and user_id = v_user and status = 'active') then
    raise exception 'That person is already a member';
  end if;
  perform private.add_membership(p_room, v_user);
end $$;

create function public.update_member(p_room uuid, p_user uuid, p_role text, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.room_members;
begin
  perform 1 from public.rooms where id = p_room for no key update;  -- serialize last-admin check
  perform private.require_admin(p_room);
  select * into v from public.room_members where room_id = p_room and user_id = p_user for update;
  if not found then raise exception 'Member not found'; end if;
  if v.role = 'admin' and v.status = 'active' and (p_role <> 'admin' or p_status <> 'active')
     and (select count(*) from public.room_members where room_id = p_room and role = 'admin' and status = 'active') = 1 then
    raise exception 'The room must keep at least one active admin';
  end if;
  if v.status = 'inactive' and p_status = 'active' then
    perform private.add_membership(p_room, p_user);
  end if;
  update public.room_members set role = p_role, status = p_status,
    left_at = case when p_status = 'inactive' then coalesce(left_at, now()) end
  where room_id = p_room and user_id = p_user;
end $$;

------------------------------------------------------------------ expenses
create function private.check_category(p_room uuid, p_category uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.expense_categories where id = p_category and (room_id is null or room_id = p_room)) then
    raise exception 'Invalid category';
  end if;
end $$;

create function public.add_expense(p_room uuid, p_title text, p_amount numeric, p_category uuid, p_date date,
  p_paid_by uuid, p_method text, p_description text default null, p_notes text default null, p_request_id uuid default gen_random_uuid())
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_period public.monthly_periods;
begin
  perform private.require_member(p_room);
  -- Idempotent: a retried submission returns the original record.
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || p_request_id::text, 0));
  select id into v_id from public.expenses where created_by = auth.uid() and client_request_id = p_request_id and room_id = p_room;
  if found then return v_id; end if;
  perform private.check_amount(p_amount);
  perform private.check_date(p_room, p_date);
  perform private.check_category(p_room, p_category);
  perform private.require_active_user(p_room, p_paid_by);
  v_period := private.ensure_period(p_room, p_date);
  perform private.require_open(v_period.id);
  insert into public.expenses (room_id, period_id, title, amount, category_id, expense_date, paid_by, payment_method,
    description, notes, client_request_id, created_by, updated_by)
  values (p_room, v_period.id, trim(p_title), p_amount, p_category, p_date, p_paid_by, p_method,
    nullif(trim(p_description),''), nullif(trim(p_notes),''), p_request_id, auth.uid(), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create function public.update_expense(p_id uuid, p_title text, p_amount numeric, p_category uuid, p_date date,
  p_paid_by uuid, p_method text, p_description text, p_notes text, p_expected_updated_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.expenses; v_period public.monthly_periods;
begin
  select * into v from public.expenses where id = p_id for update;
  if not found then raise exception 'Expense not found'; end if;
  perform private.require_member(v.room_id);
  if v.created_by <> auth.uid() and not private.is_admin(v.room_id) then
    raise exception 'Only the person who added this expense or an admin can edit it' using errcode='42501';
  end if;
  if v.status <> 'confirmed' then raise exception 'A reversed expense cannot be edited'; end if;
  if v.updated_at <> p_expected_updated_at then raise exception 'Someone else changed this expense. Review it and try again'; end if;
  perform private.require_open(v.period_id);
  perform private.check_amount(p_amount);
  perform private.check_category(v.room_id, p_category);
  if p_date <> v.expense_date then perform private.check_date(v.room_id, p_date); end if;
  if p_paid_by <> v.paid_by then perform private.require_active_user(v.room_id, p_paid_by); end if;
  v_period := private.ensure_period(v.room_id, p_date);
  perform private.require_open(v_period.id);
  update public.expenses set title = trim(p_title), amount = p_amount, category_id = p_category, expense_date = p_date,
    period_id = v_period.id, paid_by = p_paid_by, payment_method = p_method,
    description = nullif(trim(p_description),''), notes = nullif(trim(p_notes),''),
    updated_by = auth.uid(), updated_at = clock_timestamp()
  where id = p_id;
end $$;

create function public.reverse_expense(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.expenses;
begin
  select * into v from public.expenses where id = p_id for update;
  if not found then raise exception 'Expense not found'; end if;
  perform private.require_member(v.room_id);
  if v.created_by <> auth.uid() and not private.is_admin(v.room_id) then
    raise exception 'Only the person who added this expense or an admin can reverse it' using errcode='42501';
  end if;
  if v.status = 'reversed' then return; end if;
  if char_length(trim(coalesce(p_reason,''))) < 3 then raise exception 'Please give a reason'; end if;
  perform private.require_open(v.period_id);
  update public.expenses set status = 'reversed', reversed_by = auth.uid(), reversed_at = now(),
    reversal_reason = trim(p_reason), updated_by = auth.uid(), updated_at = clock_timestamp()
  where id = p_id;
end $$;

create function public.add_expense_receipt(p_expense uuid, p_path text, p_name text, p_mime text, p_size int)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.expenses;
begin
  select * into v from public.expenses where id = p_expense;
  if not found then raise exception 'Expense not found'; end if;
  perform private.require_member(v.room_id);
  if v.created_by <> auth.uid() and not private.is_admin(v.room_id) then
    raise exception 'Only the person who added this expense or an admin can attach receipts' using errcode='42501';
  end if;
  if p_path not like v.room_id::text || '/expenses/' || v.id::text || '/%' then raise exception 'Invalid file path'; end if;
  if p_mime not in ('image/jpeg','image/png','image/webp','application/pdf') then raise exception 'Unsupported file type'; end if;
  if (select count(*) from public.expense_receipts where expense_id = p_expense) >= 5 then raise exception 'At most 5 receipts per expense'; end if;
  insert into public.expense_receipts (room_id, expense_id, storage_path, file_name, mime_type, size_bytes, uploaded_by)
  values (v.room_id, v.id, p_path, left(p_name,200), p_mime, p_size, auth.uid());
end $$;

------------------------------------------------------------------ contributions
create function private.outstanding(p_period uuid, p_user uuid, p_exclude uuid default null) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce((select expected_amount from public.period_dues where period_id = p_period and user_id = p_user), 0)
       - coalesce((select sum(amount) from public.contributions
                   where period_id = p_period and user_id = p_user and status = 'confirmed' and id is distinct from p_exclude), 0);
$$;

-- Admin entries are confirmed immediately; a member may report their own payment, which stays
-- "pending" (and out of the balance) until an admin confirms it.
create function public.record_contribution(p_room uuid, p_user uuid, p_month date, p_amount numeric, p_paid_on date,
  p_method text, p_note text default null, p_request_id uuid default gen_random_uuid())
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_due public.monthly_periods; v_post public.monthly_periods; v_admin boolean; v_left numeric;
begin
  perform private.require_member(p_room);
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || p_request_id::text, 0));
  select id into v_id from public.contributions where created_by = auth.uid() and client_request_id = p_request_id and room_id = p_room;
  if found then return v_id; end if;
  v_admin := private.is_admin(p_room);
  if not v_admin and p_user <> auth.uid() then raise exception 'You can only report your own contribution' using errcode='42501'; end if;
  perform private.check_amount(p_amount);
  perform private.check_date(p_room, p_paid_on);
  if date_trunc('month', p_month)::date > date_trunc('month', private.today(p_room))::date then
    raise exception 'Contributions for future months are not supported';
  end if;
  v_due := private.ensure_period(p_room, p_month);
  -- Lock the due row so two simultaneous payments cannot both pass the check below.
  perform 1 from public.period_dues where period_id = v_due.id and user_id = p_user for update;
  if not found then raise exception 'This member has no contribution due for that month'; end if;
  v_left := private.outstanding(v_due.id, p_user);
  if p_amount > v_left then
    raise exception 'Amount exceeds the pending contribution (%). Record any extra as other income', greatest(v_left,0);
  end if;
  select * into v_post from public.monthly_periods where id = v_due.id for share;
  if v_post.status = 'closed' then
    v_post := private.ensure_period(p_room, p_paid_on);  -- late payment lands in the month it was paid
  end if;
  perform private.require_open(v_post.id);
  insert into public.contributions (room_id, period_id, posted_period_id, user_id, amount, paid_on, payment_method, note,
    status, confirmed_by, confirmed_at, client_request_id, created_by, updated_by)
  values (p_room, v_due.id, v_post.id, p_user, p_amount, p_paid_on, p_method, nullif(trim(p_note),''),
    case when v_admin then 'confirmed' else 'pending' end,
    case when v_admin then auth.uid() end, case when v_admin then now() end,
    p_request_id, auth.uid(), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create function public.confirm_contribution(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.contributions; v_post public.monthly_periods;
begin
  select * into v from public.contributions where id = p_id for update;
  if not found then raise exception 'Contribution not found'; end if;
  perform private.require_admin(v.room_id);
  if v.status <> 'pending' then raise exception 'This contribution is not awaiting confirmation'; end if;
  perform 1 from public.period_dues where period_id = v.period_id and user_id = v.user_id for update;
  if v.amount > private.outstanding(v.period_id, v.user_id) then raise exception 'This would exceed the amount due'; end if;
  select * into v_post from public.monthly_periods where id = v.posted_period_id for share;
  if v_post.status = 'closed' then v_post := private.ensure_period(v.room_id, private.today(v.room_id)); end if;
  perform private.require_open(v_post.id);
  update public.contributions set status = 'confirmed', posted_period_id = v_post.id, confirmed_by = auth.uid(),
    confirmed_at = now(), updated_by = auth.uid(), updated_at = now() where id = p_id;
end $$;

create function public.correct_contribution(p_id uuid, p_amount numeric, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.contributions;
begin
  select * into v from public.contributions where id = p_id for update;
  if not found then raise exception 'Contribution not found'; end if;
  perform private.require_admin(v.room_id);
  if v.status = 'reversed' then raise exception 'A reversed contribution cannot be corrected'; end if;
  perform private.check_amount(p_amount);
  if char_length(trim(coalesce(p_reason,''))) < 3 then raise exception 'Please give a reason'; end if;
  perform private.require_open(v.posted_period_id);
  perform 1 from public.period_dues where period_id = v.period_id and user_id = v.user_id for update;
  if p_amount > private.outstanding(v.period_id, v.user_id, v.id) then raise exception 'This would exceed the amount due'; end if;
  update public.contributions set amount = p_amount, status_reason = trim(p_reason), updated_by = auth.uid(), updated_at = now() where id = p_id;
end $$;

create function public.reverse_contribution(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.contributions;
begin
  select * into v from public.contributions where id = p_id for update;
  if not found then raise exception 'Contribution not found'; end if;
  perform private.require_member(v.room_id);
  -- Admins may reverse anything; a member may withdraw their own unconfirmed report.
  if not private.is_admin(v.room_id) and not (v.status = 'pending' and v.created_by = auth.uid()) then
    raise exception 'Only a room admin can do this' using errcode='42501';
  end if;
  if v.status = 'reversed' then return; end if;
  if char_length(trim(coalesce(p_reason,''))) < 3 then raise exception 'Please give a reason'; end if;
  if v.status = 'confirmed' then perform private.require_open(v.posted_period_id); end if;
  update public.contributions set status = 'reversed', status_reason = trim(p_reason), updated_by = auth.uid(), updated_at = now() where id = p_id;
end $$;

create function public.set_member_due(p_period uuid, p_user uuid, p_amount numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare v_room uuid;
begin
  select room_id into v_room from public.monthly_periods where id = p_period;
  perform private.require_admin(v_room);
  perform private.check_amount(p_amount, true);
  perform private.require_open(p_period);
  perform 1 from public.period_dues where period_id = p_period and user_id = p_user for update;
  if p_amount < coalesce((select sum(amount) from public.contributions where period_id = p_period and user_id = p_user and status='confirmed'),0) then
    raise exception 'Due cannot be lower than what has already been paid';
  end if;
  insert into public.period_dues (room_id, period_id, user_id, expected_amount) values (v_room, p_period, p_user, p_amount)
  on conflict (period_id, user_id) do update set expected_amount = excluded.expected_amount, updated_at = now();
end $$;

------------------------------------------------------------------ income
create function public.add_income(p_room uuid, p_title text, p_amount numeric, p_category text, p_date date,
  p_received_by uuid, p_method text, p_description text default null, p_request_id uuid default gen_random_uuid())
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_period public.monthly_periods;
begin
  perform private.require_member(p_room);
  if not private.is_admin(p_room) and not (select allow_member_income from public.rooms where id = p_room) then
    raise exception 'Only admins can record income in this room' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || p_request_id::text, 0));
  select id into v_id from public.income_transactions where created_by = auth.uid() and client_request_id = p_request_id and room_id = p_room;
  if found then return v_id; end if;
  perform private.check_amount(p_amount);
  perform private.check_date(p_room, p_date);
  perform private.require_active_user(p_room, p_received_by);
  v_period := private.ensure_period(p_room, p_date);
  perform private.require_open(v_period.id);
  insert into public.income_transactions (room_id, period_id, title, amount, category, income_date, description,
    received_by, payment_method, client_request_id, created_by, updated_by)
  values (p_room, v_period.id, trim(p_title), p_amount, p_category, p_date, nullif(trim(p_description),''),
    p_received_by, p_method, p_request_id, auth.uid(), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create function public.reverse_income(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.income_transactions;
begin
  select * into v from public.income_transactions where id = p_id for update;
  if not found then raise exception 'Income not found'; end if;
  perform private.require_member(v.room_id);
  if v.created_by <> auth.uid() and not private.is_admin(v.room_id) then
    raise exception 'Only the person who added this income or an admin can reverse it' using errcode='42501';
  end if;
  if v.status = 'reversed' then return; end if;
  if char_length(trim(coalesce(p_reason,''))) < 3 then raise exception 'Please give a reason'; end if;
  perform private.require_open(v.period_id);
  update public.income_transactions set status='reversed', status_reason=trim(p_reason), updated_by=auth.uid(), updated_at=now() where id=p_id;
end $$;

------------------------------------------------------------------ budgets & categories
create function public.set_budget(p_room uuid, p_category uuid, p_month date, p_amount numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin(p_room);
  perform private.check_category(p_room, p_category);
  perform private.check_amount(p_amount, true);
  insert into public.budgets (room_id, category_id, month, amount, updated_by)
  values (p_room, p_category, date_trunc('month',p_month)::date, p_amount, auth.uid())
  on conflict (room_id, category_id, month) do update set amount = excluded.amount, updated_by = auth.uid(), updated_at = now();
end $$;

create function public.add_category(p_room uuid, p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.require_admin(p_room);
  if exists (select 1 from public.expense_categories where (room_id is null or room_id = p_room) and lower(name) = lower(trim(p_name))) then
    raise exception 'That category already exists';
  end if;
  insert into public.expense_categories (room_id, name) values (p_room, trim(p_name)) returning id into v_id;
  return v_id;
end $$;

------------------------------------------------------------------ summaries (computed in PostgreSQL)
create function private.build_summary(p_room uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  p public.monthly_periods;
  v_contrib numeric(14,2); v_income numeric(14,2); v_expense numeric(14,2);
  v_members jsonb; v_categories jsonb; v_expected numeric(14,2); v_paid numeric(14,2); v_pending numeric(14,2);
  v_prev public.monthly_periods; v_prev_balance numeric(14,2);
begin
  select * into p from public.monthly_periods where room_id = p_room and month = v_month;

  select coalesce(sum(amount) filter (where source_type='contribution'),0),
         coalesce(sum(amount) filter (where source_type='income'),0),
         coalesce(-sum(amount) filter (where source_type='expense'),0)
    into v_contrib, v_income, v_expense
    from public.fund_transactions where period_id = p.id;

  with d as (
    select d.user_id, d.expected_amount as expected,
      coalesce((select sum(amount) from public.contributions c where c.period_id = d.period_id and c.user_id = d.user_id and c.status='confirmed'),0) as paid,
      coalesce((select sum(amount) from public.contributions c where c.period_id = d.period_id and c.user_id = d.user_id and c.status='pending'),0) as awaiting
    from public.period_dues d where d.period_id = p.id)
  select coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'expected', expected, 'paid', paid, 'awaiting', awaiting,
           'pending', greatest(expected - paid, 0),
           'status', case when paid >= expected then 'paid' when paid > 0 then 'partial' else 'pending' end)), '[]'),
         coalesce(sum(expected),0), coalesce(sum(paid),0), coalesce(sum(greatest(expected-paid,0)),0)
    into v_members, v_expected, v_paid, v_pending from d;

  select coalesce(jsonb_agg(jsonb_build_object('category_id', category_id, 'name', name, 'total', total) order by total desc), '[]')
    into v_categories
    from (select e.category_id, c.name, sum(e.amount) as total
          from public.expenses e join public.expense_categories c on c.id = e.category_id
          where e.period_id = p.id and e.status = 'confirmed' group by 1,2) x;

  select * into v_prev from public.monthly_periods where room_id = p_room and month < v_month order by month desc limit 1;
  if v_prev.status = 'open' then
    select v_prev.opening_balance + coalesce(sum(amount),0) into v_prev_balance
      from public.fund_transactions where period_id = v_prev.id;
  end if;

  return jsonb_build_object(
    'period_id', p.id, 'month', v_month, 'status', coalesce(p.status,'open'),
    'opening_balance', coalesce(p.opening_balance,0),
    'contributions', v_contrib, 'other_income', v_income, 'expenses', v_expense,
    'available_balance', coalesce(p.opening_balance,0) + v_contrib + v_income - v_expense,
    'expected_contributions', v_expected, 'paid_towards_dues', v_paid, 'pending_contributions', v_pending,
    'members', v_members, 'categories', v_categories,
    'closing_balance', p.closing_balance, 'carry_forward', p.carry_forward, 'unallocated', p.unallocated,
    'closed_by', p.closed_by, 'closed_at', p.closed_at, 'reopen_reason', p.reopen_reason,
    'unclosed_previous', case when v_prev.status = 'open' then
        jsonb_build_object('month', v_prev.month, 'balance', v_prev_balance) end,
    'is_first_period', p.id is not null and v_prev.id is null);
end $$;

create function public.get_period_summary(p_room uuid, p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_member(p_room);
  return private.build_summary(p_room, p_month);
end $$;

-- Opens the current month (and dues) if nobody has touched it yet.
create function public.open_current_period(p_room uuid)
returns date language plpgsql security definer set search_path = '' as $$
declare v_month date;
begin
  perform private.require_member(p_room);
  v_month := date_trunc('month', private.today(p_room))::date;
  if not exists (select 1 from public.monthly_periods where room_id = p_room and month = v_month) then
    perform private.ensure_period(p_room, v_month);
  end if;
  return v_month;
end $$;

create function public.get_balance_history(p_room uuid, p_from date, p_to date)
returns table (month date, status text, opening_balance numeric, contributions numeric, other_income numeric,
  expenses numeric, closing_balance numeric, carry_forward numeric, unallocated numeric,
  expected_contributions numeric, paid_towards_dues numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_member(p_room);
  return query
  select p.month, p.status, p.opening_balance, f.c, f.i, f.e, p.opening_balance + f.c + f.i - f.e,
         p.carry_forward, p.unallocated,
         coalesce((select sum(d.expected_amount) from public.period_dues d where d.period_id = p.id),0),
         coalesce((select sum(c.amount) from public.contributions c where c.period_id = p.id and c.status='confirmed'),0)
  from public.monthly_periods p
  cross join lateral (
    select coalesce(sum(t.amount) filter (where t.source_type='contribution'),0) c,
           coalesce(sum(t.amount) filter (where t.source_type='income'),0) i,
           coalesce(-sum(t.amount) filter (where t.source_type='expense'),0) e
    from public.fund_transactions t where t.period_id = p.id) f
  where p.room_id = p_room and p.month between date_trunc('month',p_from)::date and p_to
  order by p.month;
end $$;

create function public.get_expense_report(p_room uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform private.require_member(p_room);
  with e as (select * from public.expenses where room_id = p_room and status='confirmed' and expense_date between p_from and p_to)
  select jsonb_build_object(
    'total', coalesce((select sum(amount) from e),0),
    'count', (select count(*) from e),
    'by_category', coalesce((select jsonb_agg(x order by x.total desc) from
        (select c.name, sum(e.amount) total, count(*) count from e join public.expense_categories c on c.id=e.category_id group by c.name) x), '[]'),
    'by_member', coalesce((select jsonb_agg(x) from (
        select m.user_id,
          coalesce((select sum(amount) from e where e.paid_by = m.user_id),0) as paid_expenses,
          (select count(*) from e where e.created_by = m.user_id) as expenses_added,
          coalesce((select sum(amount) from public.contributions c where c.room_id = p_room and c.user_id = m.user_id
             and c.status='confirmed' and c.paid_on between p_from and p_to),0) as contributed
        from public.room_members m where m.room_id = p_room) x), '[]'))
  into v;
  return v;
end $$;

------------------------------------------------------------------ monthly closing
create function public.set_opening_balance(p_period uuid, p_amount numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.monthly_periods;
begin
  select * into v from public.monthly_periods where id = p_period for update;
  if not found then raise exception 'Month not found'; end if;
  perform private.require_admin(v.room_id);
  perform private.check_amount(p_amount, true);
  perform private.require_open(p_period);
  if exists (select 1 from public.monthly_periods where room_id = v.room_id and month < v.month) then
    raise exception 'Opening balance can only be set for the first month; later months come from closing';
  end if;
  update public.monthly_periods set opening_balance = p_amount where id = p_period;
end $$;

-- p_mode: 'full' | 'custom' | 'none'. p_expected_balance guards against closing on stale figures.
create function public.close_month(p_room uuid, p_month date, p_mode text, p_amount numeric default null, p_expected_balance numeric default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.monthly_periods; v_next public.monthly_periods;
  v_month date := date_trunc('month', p_month)::date;
  v_balance numeric(14,2); v_carry numeric(14,2); v_report jsonb;
begin
  perform private.require_admin(p_room);
  perform 1 from public.rooms where id = p_room for no key update;
  select * into v from public.monthly_periods where room_id = p_room and month = v_month for update;
  if not found then raise exception 'There is nothing to close for that month'; end if;
  if v.status = 'closed' then raise exception 'This month is already closed'; end if;
  if v_month > date_trunc('month', private.today(p_room))::date then raise exception 'A future month cannot be closed'; end if;
  if exists (select 1 from public.monthly_periods where room_id = p_room and month < v_month and status = 'open') then
    raise exception 'Close earlier months first';
  end if;
  if exists (select 1 from public.contributions where posted_period_id = v.id and status = 'pending') then
    raise exception 'Confirm or reverse the contributions awaiting confirmation first';
  end if;
  select v.opening_balance + coalesce(sum(amount),0) into v_balance from public.fund_transactions where period_id = v.id;
  if p_expected_balance is not null and p_expected_balance <> v_balance then
    raise exception 'The balance changed to % while you were reviewing. Check it and try again', v_balance;
  end if;
  if v_balance < 0 then
    if p_mode <> 'full' then raise exception 'A deficit must be carried forward in full'; end if;
    v_carry := v_balance;
  elsif p_mode = 'full' then v_carry := v_balance;
  elsif p_mode = 'none' then v_carry := 0;
  elsif p_mode = 'custom' then
    perform private.check_amount(p_amount, true);
    if p_amount > v_balance then raise exception 'Carry-forward cannot exceed the closing balance'; end if;
    v_carry := p_amount;
  else raise exception 'Invalid carry-forward option';
  end if;
  v_report := private.build_summary(p_room, v_month) || jsonb_build_object('status','closed',
      'closing_balance', v_balance, 'carry_forward', v_carry, 'unallocated', v_balance - v_carry,
      'closed_by', auth.uid(), 'closed_at', now());
  update public.monthly_periods set status='closed', closing_balance=v_balance, carry_forward=v_carry,
    unallocated=v_balance-v_carry, closed_by=auth.uid(), closed_at=now(), closing_report=v_report
  where id = v.id;
  v_next := private.ensure_period(p_room, (v_month + interval '1 month')::date);
  update public.monthly_periods set opening_balance = v_carry where id = v_next.id;
end $$;

create function public.reopen_month(p_period uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.monthly_periods;
begin
  select * into v from public.monthly_periods where id = p_period;
  if not found then raise exception 'Month not found'; end if;
  perform private.require_admin(v.room_id);
  perform 1 from public.rooms where id = v.room_id for no key update;
  select * into v from public.monthly_periods where id = p_period for update;
  if v.status <> 'closed' then raise exception 'This month is not closed'; end if;
  if char_length(trim(coalesce(p_reason,''))) < 5 then raise exception 'A reason of at least 5 characters is required'; end if;
  if exists (select 1 from public.monthly_periods where room_id = v.room_id and month > v.month and status='closed') then
    raise exception 'Reopen the later closed months first';
  end if;
  update public.monthly_periods set status='open', closing_balance=null, carry_forward=null, unallocated=null,
    closed_by=null, closed_at=null, closing_report=null, reopened_by=auth.uid(), reopened_at=now(), reopen_reason=trim(p_reason)
  where id = p_period;
  update public.monthly_periods set opening_balance = 0
    where room_id = v.room_id and month = (v.month + interval '1 month')::date;
end $$;

------------------------------------------------------------------ rent
create function public.save_rent_settings(p_room uuid, p_rent numeric, p_due_day int, p_owner text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin(p_room);
  perform private.check_amount(p_rent, true);
  insert into public.rent_settings (room_id, monthly_rent, due_day, owner_name, updated_by)
  values (p_room, p_rent, p_due_day, nullif(trim(p_owner),''), auth.uid())
  on conflict (room_id) do update set monthly_rent=excluded.monthly_rent, due_day=excluded.due_day,
    owner_name=excluded.owner_name, updated_by=auth.uid(), updated_at=now();
end $$;

-- (Re)splits the configured rent equally among active members; leftover paise go to the first members.
create function public.split_rent(p_room uuid, p_month date)
returns void language plpgsql security definer set search_path = '' as $$
declare v_rent numeric(12,2); v_n int; v_paise bigint; v_month date := date_trunc('month',p_month)::date;
begin
  perform private.require_admin(p_room);
  perform 1 from public.rooms where id = p_room for no key update;
  select monthly_rent into v_rent from public.rent_settings where room_id = p_room;
  if v_rent is null then raise exception 'Set the monthly rent first'; end if;
  select count(*) into v_n from public.room_members where room_id = p_room and status='active';
  v_paise := (v_rent * 100)::bigint;
  update public.rent_shares set share_amount = 0, updated_at = now() where room_id = p_room and month = v_month;
  insert into public.rent_shares (room_id, month, user_id, share_amount)
  select p_room, v_month, user_id,
    (v_paise / v_n + case when row_number() over (order by joined_at, user_id) <= v_paise % v_n then 1 else 0 end)::numeric / 100
  from public.room_members where room_id = p_room and status='active'
  on conflict (room_id, month, user_id) do update set share_amount = excluded.share_amount, updated_at = now();
end $$;

create function public.set_rent_share(p_room uuid, p_month date, p_user uuid, p_amount numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin(p_room);
  perform private.check_amount(p_amount, true);
  insert into public.rent_shares (room_id, month, user_id, share_amount)
  values (p_room, date_trunc('month',p_month)::date, p_user, p_amount)
  on conflict (room_id, month, user_id) do update set share_amount = excluded.share_amount, updated_at = now();
end $$;

create function private.check_rent_receipt(p_room uuid, p_path text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_path is not null and p_path not like p_room::text || '/rent/%' then raise exception 'Invalid file path'; end if;
end $$;

create function public.record_rent_contribution(p_room uuid, p_month date, p_user uuid, p_collected_by uuid, p_amount numeric,
  p_paid_on date, p_method text, p_note text default null, p_receipt text default null, p_request_id uuid default gen_random_uuid())
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.require_member(p_room);
  if not private.is_admin(p_room) and auth.uid() not in (p_user, p_collected_by) then
    raise exception 'You can only record rent you paid or collected' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || p_request_id::text, 0));
  select id into v_id from public.rent_contributions where created_by=auth.uid() and client_request_id=p_request_id and room_id=p_room;
  if found then return v_id; end if;
  perform private.check_amount(p_amount);
  perform private.check_date(p_room, p_paid_on);
  perform private.check_rent_receipt(p_room, p_receipt);
  insert into public.rent_contributions (room_id, month, user_id, collected_by, amount, paid_on, payment_method, note, receipt_path, client_request_id, created_by)
  values (p_room, date_trunc('month',p_month)::date, p_user, p_collected_by, p_amount, p_paid_on, p_method, nullif(trim(p_note),''), p_receipt, p_request_id, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create function public.record_rent_payment(p_room uuid, p_month date, p_paid_by uuid, p_amount numeric,
  p_paid_on date, p_method text, p_note text default null, p_receipt text default null, p_request_id uuid default gen_random_uuid())
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.require_member(p_room);
  if not private.is_admin(p_room) and p_paid_by <> auth.uid() then
    raise exception 'You can only record rent that you paid' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || p_request_id::text, 0));
  select id into v_id from public.rent_payments where created_by=auth.uid() and client_request_id=p_request_id and room_id=p_room;
  if found then return v_id; end if;
  perform private.check_amount(p_amount);
  perform private.check_date(p_room, p_paid_on);
  perform private.check_rent_receipt(p_room, p_receipt);
  insert into public.rent_payments (room_id, month, paid_by, amount, paid_on, payment_method, note, receipt_path, client_request_id, created_by)
  values (p_room, date_trunc('month',p_month)::date, p_paid_by, p_amount, p_paid_on, p_method, nullif(trim(p_note),''), p_receipt, p_request_id, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create function public.reverse_rent_record(p_kind text, p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_room uuid; v_by uuid;
begin
  if p_kind = 'contribution' then select room_id, created_by into v_room, v_by from public.rent_contributions where id=p_id;
  elsif p_kind = 'payment' then select room_id, created_by into v_room, v_by from public.rent_payments where id=p_id;
  end if;
  if v_room is null then raise exception 'Record not found'; end if;
  perform private.require_member(v_room);
  if v_by <> auth.uid() and not private.is_admin(v_room) then raise exception 'Only the recorder or an admin can reverse this' using errcode='42501'; end if;
  if char_length(trim(coalesce(p_reason,''))) < 3 then raise exception 'Please give a reason'; end if;
  if p_kind = 'contribution' then
    update public.rent_contributions set status='reversed', status_reason=trim(p_reason) where id=p_id and status='confirmed';
  else
    update public.rent_payments set status='reversed', status_reason=trim(p_reason) where id=p_id and status='confirmed';
  end if;
end $$;

-- net = paid to owner + given to other members - received from other members.
-- This single rule covers "everyone pays own share", "one pays all and is reimbursed" and "collect then pay".
create function public.get_rent_summary(p_room uuid, p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_month date := date_trunc('month',p_month)::date; v jsonb;
begin
  perform private.require_member(p_room);
  with rc as (select * from public.rent_contributions where room_id=p_room and month=v_month and status='confirmed'),
       rp as (select * from public.rent_payments where room_id=p_room and month=v_month and status='confirmed'),
  m as (
    select mm.user_id, coalesce(s.share_amount,0) share,
      coalesce((select sum(amount) from rp where rp.paid_by=mm.user_id),0) to_owner,
      coalesce((select sum(amount) from rc where rc.user_id=mm.user_id),0) given,
      coalesce((select sum(amount) from rc where rc.collected_by=mm.user_id),0) received,
      coalesce((select sum(amount) from rc where rc.user_id=mm.user_id and rc.collected_by=mm.user_id),0) self_given
    from public.room_members mm
    left join public.rent_shares s on s.room_id=mm.room_id and s.user_id=mm.user_id and s.month=v_month
    where mm.room_id=p_room and (mm.status='active' or s.id is not null
       or exists(select 1 from rc where mm.user_id in (rc.user_id, rc.collected_by))
       or exists(select 1 from rp where rp.paid_by=mm.user_id)))
  select jsonb_build_object(
    'month', v_month,
    'monthly_rent', coalesce((select monthly_rent from public.rent_settings where room_id=p_room),0),
    'total_shares', coalesce((select sum(share) from m),0),
    'paid_to_owner', coalesce((select sum(amount) from rp),0),
    'owner_pending', greatest(coalesce((select monthly_rent from public.rent_settings where room_id=p_room),0) - coalesce((select sum(amount) from rp),0), 0),
    'collected', coalesce((select sum(amount) from rc),0),
    'pending_from_members', coalesce((select sum(greatest(share - greatest(to_owner+given-received, self_given),0)) from m),0),
    'members', coalesce((select jsonb_agg(jsonb_build_object('user_id',user_id,'share',share,
        'settled', greatest(to_owner+given-received, self_given),
        'pending', greatest(share - greatest(to_owner+given-received, self_given),0),
        'holding', greatest(received - to_owner - self_given, 0),
        'owed_back', greatest(to_owner+given-received - share, 0))) from m), '[]'))
  into v;
  return v;
end $$;

------------------------------------------------------------------ notifications
create function public.mark_notifications_read(p_room uuid, p_id uuid default null)
returns void language sql security definer set search_path = '' as $$
  update public.notifications set read_at = now()
  where user_id = auth.uid() and room_id = p_room and read_at is null and (p_id is null or id = p_id);
$$;

create function public.send_contribution_reminders(p_room uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  perform private.require_admin(p_room);
  perform 1 from public.rooms where id = p_room for no key update;
  insert into public.notifications (room_id, user_id, actor_id, type, title, body)
  select p_room, d.user_id, auth.uid(), 'contribution_reminder', 'Pending contribution reminder',
    format('%s: %s %s pending', to_char(p.month,'FMMonth YYYY'), r.currency, private.outstanding(p.id, d.user_id))
  from public.monthly_periods p
  join public.period_dues d on d.period_id = p.id
  join public.rooms r on r.id = p.room_id
  join public.room_members m on m.room_id = p.room_id and m.user_id = d.user_id and m.status='active'
  where p.room_id = p_room and p.month = date_trunc('month', private.today(p_room))::date
    and private.outstanding(p.id, d.user_id) > 0
    and not exists (select 1 from public.notifications n where n.room_id=p_room and n.user_id=d.user_id
       and n.type='contribution_reminder' and n.created_at > now() - interval '1 day');
  get diagnostics v_count = row_count;
  return v_count;
end $$;
