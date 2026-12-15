-- Internal helpers and triggers. The "private" schema is not exposed by the Supabase API.

create function private.is_member(p_room uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.room_members
    where room_id = p_room and user_id = auth.uid() and status = 'active');
$$;

create function private.is_admin(p_room uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.room_members
    where room_id = p_room and user_id = auth.uid() and status = 'active' and role = 'admin');
$$;

create function private.shares_room(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.room_members me
    join public.room_members them on them.room_id = me.room_id
    where me.user_id = auth.uid() and me.status = 'active' and them.user_id = p_user);
$$;

create function private.safe_uuid(p text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin return p::uuid; exception when others then return null; end $$;

create function private.require_member(p_room uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null or not private.is_member(p_room) then
    raise exception 'You do not have access to this room' using errcode = '42501';
  end if;
end $$;

create function private.require_admin(p_room uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null or not private.is_admin(p_room) then
    raise exception 'Only a room admin can do this' using errcode = '42501';
  end if;
end $$;

create function private.require_active_user(p_room uuid, p_user uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.room_members where room_id = p_room and user_id = p_user and status = 'active') then
    raise exception 'Selected person is not an active member of this room';
  end if;
end $$;

create function private.check_amount(p_amount numeric, p_allow_zero boolean default false) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_amount is null or p_amount = 'NaN'::numeric or p_amount < 0 or (p_amount = 0 and not p_allow_zero) then
    raise exception 'Amount must be greater than zero';
  end if;
  if p_amount <> round(p_amount, 2) then raise exception 'Amount can have at most 2 decimal places'; end if;
  if p_amount > 10000000 then raise exception 'Amount is too large'; end if;
end $$;

create function private.today(p_room uuid) returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone r.timezone)::date from public.rooms r where r.id = p_room;
$$;

create function private.check_date(p_room uuid, p_date date) returns void
language plpgsql stable security definer set search_path = '' as $$
declare v_min date;
begin
  select (date_trunc('month', created_at at time zone timezone) - interval '1 month')::date
    into v_min from public.rooms where id = p_room;
  if p_date is null or p_date > private.today(p_room) then raise exception 'Date cannot be in the future'; end if;
  if p_date < v_min then raise exception 'Date is too far in the past (earliest allowed: %)', v_min; end if;
end $$;

-- Get (creating if needed) the period for a month and lock it against concurrent closing.
create function private.ensure_period(p_room uuid, p_month date) returns public.monthly_periods
language plpgsql security definer set search_path = '' as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v public.monthly_periods;
  v_prev public.monthly_periods;
  v_amount numeric(12,2);
begin
  select * into v from public.monthly_periods where room_id = p_room and month = v_month for share;
  if found then return v; end if;

  -- Serialize period creation per room.
  perform 1 from public.rooms where id = p_room for no key update;
  select * into v from public.monthly_periods where room_id = p_room and month = v_month for share;
  if found then return v; end if;

  if exists (select 1 from public.monthly_periods where room_id = p_room and month > v_month and status = 'closed') then
    raise exception 'A later month is already closed, so this month cannot be opened';
  end if;

  select monthly_contribution into v_amount from public.rooms where id = p_room;
  select * into v_prev from public.monthly_periods
    where room_id = p_room and month = (v_month - interval '1 month')::date;

  insert into public.monthly_periods (room_id, month, contribution_amount, opening_balance)
  values (p_room, v_month, v_amount,
          case when v_prev.status = 'closed' then v_prev.carry_forward else 0 end)
  returning * into v;

  -- Dues for members who belonged to the room in that month.
  insert into public.period_dues (room_id, period_id, user_id, expected_amount)
  select p_room, v.id, m.user_id, v_amount
  from public.room_members m join public.rooms r on r.id = m.room_id
  where m.room_id = p_room and m.status = 'active'
    and (date_trunc('month', m.joined_at at time zone r.timezone)::date <= v_month
         or v_month >= date_trunc('month', now() at time zone r.timezone)::date);
  return v;
end $$;

create function private.require_open(p_period uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_status text; v_month date;
begin
  select status, month into v_status, v_month from public.monthly_periods where id = p_period for share;
  if v_status <> 'open' then
    raise exception '% is closed. An admin must reopen it first', to_char(v_month, 'FMMonth YYYY');
  end if;
end $$;

------------------------------------------------------------------ ledger
create function private.post_ledger() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_type text := tg_argv[0];
  v_sign int := case when tg_argv[0] = 'expense' then -1 else 1 end;
  v_old_period uuid; v_new_period uuid;
  v_old numeric(12,2) := 0; v_new numeric(12,2) := 0;
  o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  n jsonb := to_jsonb(new);
  k text := case when tg_argv[0] = 'contribution' then 'posted_period_id' else 'period_id' end;
begin
  v_new_period := (n->>k)::uuid;
  if n->>'status' = 'confirmed' then v_new := v_sign * (n->>'amount')::numeric; end if;
  if o is not null then
    v_old_period := (o->>k)::uuid;
    if o->>'status' = 'confirmed' then v_old := v_sign * (o->>'amount')::numeric; end if;
  end if;
  if v_old_period is not distinct from v_new_period and v_old = v_new then return new; end if;
  if v_old <> 0 then
    insert into public.fund_transactions (room_id, period_id, source_type, source_id, amount, created_by)
    values ((n->>'room_id')::uuid, v_old_period, v_type, (n->>'id')::uuid, -v_old, auth.uid());
  end if;
  if v_new <> 0 then
    insert into public.fund_transactions (room_id, period_id, source_type, source_id, amount, created_by)
    values ((n->>'room_id')::uuid, v_new_period, v_type, (n->>'id')::uuid, v_new, auth.uid());
  end if;
  return new;
end $$;

create trigger ledger after insert or update on public.expenses for each row execute function private.post_ledger('expense');
create trigger ledger after insert or update on public.contributions for each row execute function private.post_ledger('contribution');
create trigger ledger after insert or update on public.income_transactions for each row execute function private.post_ledger('income');

------------------------------------------------------------------ audit
create function private.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  n jsonb := to_jsonb(new) - 'closing_report' - 'client_request_id';
  o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) - 'closing_report' - 'client_request_id' end;
  v_room uuid;
  v_action text;
begin
  if tg_op = 'UPDATE' and (o - 'updated_at') = (n - 'updated_at') then return new; end if;
  v_room := case when tg_table_name = 'rooms' then (n->>'id')::uuid else (n->>'room_id')::uuid end;
  v_action := case
    when tg_op = 'INSERT' then 'created'
    when n->>'status' = 'reversed' and o->>'status' <> 'reversed' then 'reversed'
    when tg_table_name = 'monthly_periods' and n->>'status' = 'closed' and o->>'status' = 'open' then 'closed'
    when tg_table_name = 'monthly_periods' and n->>'status' = 'open' and o->>'status' = 'closed' then 'reopened'
    when tg_table_name = 'contributions' and n->>'status' = 'confirmed' and o->>'status' = 'pending' then 'confirmed'
    else 'updated' end;
  insert into public.activity_logs (room_id, actor_id, action, entity_type, entity_id, old_values, new_values)
  values (v_room, auth.uid(), v_action, tg_table_name, coalesce(n->>'id', n->>'room_id'), o, n);
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['rooms','room_members','expenses','expense_receipts','contributions','income_transactions',
    'rent_settings','rent_contributions','rent_payments','budgets'] loop
    execute format('create trigger audit after insert or update on public.%I for each row execute function private.audit()', t);
  end loop;
end $$;
create trigger audit after update on public.monthly_periods for each row execute function private.audit();
create trigger audit after update on public.period_dues for each row execute function private.audit();
create trigger audit after update on public.rent_shares for each row execute function private.audit();

------------------------------------------------------------------ notifications
create function private.notify(p_room uuid, p_type text, p_title text, p_body text) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (room_id, user_id, actor_id, type, title, body)
  select p_room, m.user_id, auth.uid(), p_type, p_title, p_body
  from public.room_members m
  where m.room_id = p_room and m.status = 'active' and m.user_id is distinct from auth.uid();
$$;

create function private.display_name(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(full_name,''), split_part(email,'@',1)) from public.profiles where id = p_user;
$$;

create function private.notify_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cur text;
begin
  if tg_table_name = 'room_members' then
    if tg_op = 'INSERT' and new.user_id <> (select created_by from public.rooms where id = new.room_id) then
      perform private.notify(new.room_id, 'member_joined', 'New member joined', private.display_name(new.user_id));
    end if;
    return new;
  end if;
  select currency into cur from public.rooms where id = new.room_id;
  if tg_table_name = 'expenses' then
    perform private.notify(new.room_id, 'expense_added', 'New expense added',
      format('%s added "%s" (%s %s)', private.display_name(new.created_by), new.title, cur, new.amount));
  elsif tg_table_name = 'income_transactions' then
    perform private.notify(new.room_id, 'income_added', 'Income recorded',
      format('%s: %s %s', new.title, cur, new.amount));
  elsif tg_table_name = 'contributions' then
    if new.status = 'confirmed' and (tg_op = 'INSERT' or old.status <> 'confirmed') then
      perform private.notify(new.room_id, 'contribution_recorded', 'Contribution recorded',
        format('%s paid %s %s', private.display_name(new.user_id), cur, new.amount));
    elsif new.status = 'pending' and tg_op = 'INSERT' then
      insert into public.notifications (room_id, user_id, actor_id, type, title, body)
      select new.room_id, m.user_id, auth.uid(), 'contribution_pending', 'Contribution awaiting confirmation',
        format('%s reported %s %s', private.display_name(new.user_id), cur, new.amount)
      from public.room_members m where m.room_id = new.room_id and m.role = 'admin' and m.status = 'active'
        and m.user_id is distinct from auth.uid();
    end if;
  elsif tg_table_name = 'monthly_periods' then
    if new.status = 'closed' and old.status = 'open' then
      perform private.notify(new.room_id, 'month_closed', 'Monthly closing completed',
        format('%s closed. Carried forward %s %s', to_char(new.month,'FMMonth YYYY'), cur, new.carry_forward));
    elsif new.status = 'open' and old.status = 'closed' then
      perform private.notify(new.room_id, 'month_reopened', 'Month reopened',
        format('%s: %s', to_char(new.month,'FMMonth YYYY'), new.reopen_reason));
    end if;
  end if;
  return new;
end $$;

create trigger notify after insert on public.room_members for each row execute function private.notify_event();
create trigger notify after insert on public.expenses for each row execute function private.notify_event();
create trigger notify after insert on public.income_transactions for each row execute function private.notify_event();
create trigger notify after insert or update on public.contributions for each row execute function private.notify_event();
create trigger notify after update on public.monthly_periods for each row execute function private.notify_event();

------------------------------------------------------------------ membership history
create function private.track_membership() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.membership_history (room_id,user_id,event,role,actor_id) values (new.room_id,new.user_id,'joined',new.role,auth.uid());
  elsif old.status <> new.status then
    insert into public.membership_history (room_id,user_id,event,role,actor_id)
    values (new.room_id,new.user_id, case when new.status='active' then 'reactivated' else 'deactivated' end, new.role, auth.uid());
  elsif old.role <> new.role then
    insert into public.membership_history (room_id,user_id,event,role,actor_id) values (new.room_id,new.user_id,'role_changed',new.role,auth.uid());
  end if;
  return new;
end $$;
create trigger history after insert or update on public.room_members for each row execute function private.track_membership();

------------------------------------------------------------------ new auth user -> profile
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email,''), left(coalesce(new.raw_user_meta_data->>'full_name',''), 80))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

create function private.sync_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = coalesce(new.email,''), updated_at = now() where id = new.id;
  return new;
end $$;
create trigger on_auth_email_changed after update of email on auth.users for each row execute function private.sync_email();
