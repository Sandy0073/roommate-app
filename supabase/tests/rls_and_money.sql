-- Run after shim + migrations. Impersonates real users via role + JWT claim.
create schema t;
create table t.results (ok boolean, name text);
create table t.ctx (k text primary key, v text);
grant usage on schema t to authenticated; grant all on all tables in schema t to authenticated;

create function t.check(c boolean, name text) returns void language sql as $$ insert into t.results values (coalesce(c,false), name) $$;
create function t.as_user(u uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u::text, false); execute 'set role authenticated'; end $$;
create function t.as_super() returns void language plpgsql as $$ begin execute 'reset role'; perform set_config('request.jwt.claim.sub','',false); end $$;
-- run a statement as the current role; pass if it raises (optionally matching text)
create function t.fails(q text, name text, pat text default null) returns void language plpgsql as $$
begin
  execute q; insert into t.results values (false, name || ' (should have failed)');
exception when others then
  insert into t.results values (pat is null or sqlerrm ilike '%'||pat||'%', name || case when pat is null or sqlerrm ilike '%'||pat||'%' then '' else ' [got: '||sqlerrm||']' end);
end $$;
create function t.num(q text) returns numeric language plpgsql as $$ declare r numeric; begin execute q into r; return r; end $$;
create function t.id(k text) returns uuid language sql as $$ select v::uuid from t.ctx where k = $1 $$;

-- users
insert into auth.users (id, email, raw_user_meta_data) values
 ('a0000000-0000-0000-0000-000000000001','santhosh@x.com','{"full_name":"Santhosh"}'),
 ('a0000000-0000-0000-0000-000000000002','arun@x.com','{"full_name":"Arun"}'),
 ('a0000000-0000-0000-0000-000000000003','c@x.com','{"full_name":"Cee"}'),
 ('a0000000-0000-0000-0000-000000000004','d@x.com','{"full_name":"Dee"}'),
 ('a0000000-0000-0000-0000-000000000005','e@x.com','{"full_name":"Eee"}'),
 ('a0000000-0000-0000-0000-000000000009','outsider@x.com','{"full_name":"Outsider"}');

do $$
declare
  A uuid := 'a0000000-0000-0000-0000-000000000001'; B uuid := 'a0000000-0000-0000-0000-000000000002';
  C uuid := 'a0000000-0000-0000-0000-000000000003'; D uuid := 'a0000000-0000-0000-0000-000000000004';
  E uuid := 'a0000000-0000-0000-0000-000000000005'; X uuid := 'a0000000-0000-0000-0000-000000000009';
  room uuid; room2 uuid; code text; j jsonb; per uuid; cat_groc uuid; cat_elec uuid; today date; mon date;
  e1 uuid; e2 uuid; req uuid := gen_random_uuid(); n int; bal numeric; s jsonb; cid uuid;
begin
  perform t.check((select count(*) from public.profiles) = 6, 'profiles auto-created from auth.users');

  -- room + members
  perform t.as_user(A);
  room := public.create_room('Flat 4B', 'test', 800);
  insert into t.ctx values ('room', room::text);
  code := public.create_invitation(room, null, 7, 10);
  perform t.as_user(B); j := public.join_room(code); perform t.check((j->>'ok')::boolean, 'B joins with code');
  perform t.as_user(C); perform public.join_room(code);
  perform t.as_user(D); perform public.join_room(code);
  perform t.as_user(E); perform public.join_room(code);
  perform t.as_user(X); j := public.join_room('BADCODE123'); perform t.check(not (j->>'ok')::boolean, 'bad invite code rejected');
  perform t.as_super();
  perform t.check((select count(*) from public.room_members where room_id=room and status='active') = 5, '5 active members');
  perform t.check((select count(*) from public.period_dues where room_id=room and expected_amount=800) = 5, 'dues of 800 created for all 5');
  select id into per from public.monthly_periods where room_id=room;
  select id into cat_groc from public.expense_categories where name='Groceries';
  select id into cat_elec from public.expense_categories where name='Electricity';
  today := private.today(room);

  -- opening balance 500 (admin only)
  perform t.as_user(B); perform t.fails(format('select public.set_opening_balance(%L, 500)', per), 'member cannot set opening balance', 'admin');
  perform t.as_user(A); perform public.set_opening_balance(per, 500);

  -- contributions: 5 x 800 = 4000, entered by admin
  foreach cid in array array[A,B,C,D,E] loop
    perform public.record_contribution(room, cid, today, 800, today, 'upi');
  end loop;
  -- income 200
  perform public.add_income(room, 'Cashback', 200, 'cashback', today, A, 'upi');
  -- expenses 850 + 650 = 1500 (member B adds one)
  perform t.as_user(B);
  e1 := public.add_expense(room, 'Groceries', 850, cat_groc, today, B, 'cash', null, null, req);
  e2 := public.add_expense(room, 'Power bill', 650, cat_elec, today, B, 'upi');
  -- idempotent retry
  perform t.check(public.add_expense(room, 'Groceries', 850, cat_groc, today, B, 'cash', null, null, req) = e1, 'retry with same request id returns same expense');
  perform t.as_super();
  perform t.check((select count(*) from public.expenses where room_id=room) = 2, 'retry did not create a duplicate');

  perform t.as_user(C); s := public.get_period_summary(room, today);
  perform t.check((s->>'available_balance')::numeric = 3200, 'SPEC: 500 + 4000 + 200 - 1500 = 3200 (got '||(s->>'available_balance')||')');
  perform t.check((s->>'contributions')::numeric = 4000 and (s->>'expenses')::numeric = 1500 and (s->>'other_income')::numeric = 200, 'summary components correct');
  perform t.check((s->>'pending_contributions')::numeric = 0, 'nothing pending after full payment');

  -- rent must not move the balance
  perform t.as_user(A);
  perform public.save_rent_settings(room, 10000, 5, 'Landlord');
  perform public.split_rent(room, today);
  perform public.record_rent_payment(room, today, A, 10000, today, 'bank_transfer');
  perform public.record_rent_contribution(room, today, B, A, 2000, today, 'upi');
  s := public.get_period_summary(room, today);
  perform t.check((s->>'available_balance')::numeric = 3200, 'rent payments/collections do not change fund balance');
  perform t.check(t.num(format('select sum(share_amount) from public.rent_shares where room_id=%L', room)) = 10000, 'rent split sums exactly to rent');
  s := public.get_rent_summary(room, today);
  perform t.check((s->>'paid_to_owner')::numeric = 10000 and (s->>'pending_from_members')::numeric = 6000, 'rent summary: A paid owner 10000, B reimbursed 2000, 6000 pending (got '||(s->>'pending_from_members')||')');

  -- reversing an expense restores balance
  perform t.as_user(B); perform public.reverse_expense(e2, 'entered by mistake');
  s := public.get_period_summary(room, today);
  perform t.check((s->>'available_balance')::numeric = 3850, 'reversing a 650 expense raises balance to 3850');
  perform t.check((select status from public.expenses where id=e2) = 'reversed', 'reversed expense retained (not deleted)');
  perform t.fails(format('select public.reverse_expense(%L,''ok'')', e1), 'reverse needs reason of 3+ chars', 'reason');

  -- permissions inside room
  perform t.as_user(C); perform t.fails(format('select public.update_expense(%L,''x'',10,%L,%L,%L,''cash'',null,null,now())', e1, cat_groc, today, C), 'member cannot edit someone else''s expense', 'person who added');
  perform t.fails(format('select public.close_month(%L,%L,''full'')', room, today), 'member cannot close month', 'admin');
  perform t.fails(format('select public.create_invitation(%L)', room), 'member cannot create invitations', 'admin');
  perform t.fails(format('select public.update_member(%L,%L,''admin'',''active'')', room, C), 'member cannot promote self', 'admin');
  perform t.fails(format('insert into public.expenses (room_id,period_id,title,amount,category_id,expense_date,paid_by,payment_method,client_request_id,created_by) values (%L,%L,''hack'',1,%L,%L,%L,''cash'',gen_random_uuid(),%L)', room, per, cat_groc, today, C, C), 'direct INSERT into expenses is denied');
  perform t.fails(format('update public.expenses set amount = 1 where id=%L', e1), 'direct UPDATE of expenses is denied');
  perform t.fails('delete from public.expenses', 'direct DELETE of expenses is denied');
  perform t.fails('update public.activity_logs set action = ''x''', 'activity log cannot be modified');
  perform t.fails('delete from public.activity_logs', 'activity log cannot be deleted');
  perform t.fails('select * from private.join_attempts', 'private schema not readable');
  perform t.fails(format('update public.profiles set email=''evil@x.com'' where id=%L', C), 'cannot change own email via profile update');
  perform t.fails(format('select public.add_expense(%L,''t'',-5,%L,%L,%L,''cash'')', room, cat_groc, today, C), 'negative amount rejected', 'greater than zero');
  perform t.fails(format('select public.add_expense(%L,''t'',5.555,%L,%L,%L,''cash'')', room, cat_groc, today, C), 'sub-paisa precision rejected', 'decimal');
  perform t.fails(format('select public.add_expense(%L,''t'',5,%L,%L,%L,''cash'')', room, cat_groc, today + 3, C), 'future date rejected', 'future');
  perform t.fails(format('select public.add_expense(%L,''t'',5,%L,%L,%L,''cash'')', room, cat_groc, today, X), 'paid_by must be a room member', 'active member');

  -- outsider isolation
  perform t.as_user(X);
  perform t.check((select count(*) from public.expenses) = 0, 'outsider sees 0 expenses');
  perform t.check((select count(*) from public.rooms) = 0, 'outsider sees 0 rooms');
  perform t.check((select count(*) from public.contributions) = 0 and (select count(*) from public.fund_transactions) = 0, 'outsider sees no contributions / ledger');
  perform t.check((select count(*) from public.activity_logs) = 0 and (select count(*) from public.notifications) = 0, 'outsider sees no activity / notifications');
  perform t.check((select count(*) from public.profiles) = 1, 'outsider sees only own profile');
  perform t.check((select count(*) from public.room_invitations) = 0, 'outsider sees no invitation codes');
  perform t.fails(format('select public.get_period_summary(%L,%L)', room, today), 'outsider cannot read summary', 'access');
  perform t.fails(format('select public.add_expense(%L,''t'',5,%L,%L,%L,''cash'')', room, cat_groc, today, X), 'outsider cannot add expense to other room', 'access');
  perform t.fails(format('select public.get_rent_summary(%L,%L)', room, today), 'outsider cannot read rent', 'access');
  perform t.fails(format('select public.close_month(%L,%L,''full'')', room, today), 'outsider cannot close month');
  perform t.check((select count(*) from storage.objects) >= 0, 'storage readable query runs');

  -- cross-room: B is admin of own room2, cannot touch room1 data
  perform t.as_user(X); room2 := public.create_room('Other', null, 500); 
  perform t.fails(format('select public.reverse_expense(%L,''sneaky'')', e1), 'room2 admin cannot reverse room1 expense', 'access');
  perform t.fails(format('select public.add_expense(%L,''t'',5,%L,%L,%L,''cash'')', room2, cat_groc, today, A), 'cannot use room1 member as paid_by in room2', 'active member');

  -- partial + pending-report flow (fresh member E in a new month is awkward; use room2 with a new member)
  perform t.as_user(A); perform public.update_room(room, 'Flat 4B', 'test', 800, true, false);
  perform t.as_user(X); code := public.create_invitation(room2, null, 7, 5);
  perform t.as_user(B); perform public.join_room(code);
  perform t.as_user(X);
  perform public.record_contribution(room2, X, today, 300, today, 'cash');
  s := public.get_period_summary(room2, today);
  perform t.check((s->>'contributions')::numeric = 300 and (s->>'pending_contributions')::numeric = 700, 'partial payment: 300 collected, 700 pending of 2x500 (got '||(s->>'pending_contributions')||')');
  perform t.fails(format('select public.record_contribution(%L,%L,%L,300,%L,''cash'')', room2, X, today, today), 'over-payment of dues rejected', 'exceeds');
  perform t.as_user(B);
  cid := public.record_contribution(room2, B, today, 500, today, 'upi');
  s := public.get_period_summary(room2, today);
  perform t.check((s->>'contributions')::numeric = 300 and (s->>'available_balance')::numeric = 300, 'member-reported payment stays pending, not counted');
  perform t.fails(format('select public.confirm_contribution(%L)', cid), 'member cannot confirm contributions', 'admin');
  perform t.as_user(X); perform public.confirm_contribution(cid);
  s := public.get_period_summary(room2, today);
  perform t.check((s->>'available_balance')::numeric = 800, 'admin confirmation adds to fund (800)');
  perform public.correct_contribution(cid, 400, 'typo');
  s := public.get_period_summary(room2, today);
  perform t.check((s->>'available_balance')::numeric = 700, 'correction 500->400 updates fund to 700');
  perform public.reverse_contribution(cid, 'wrong person');
  s := public.get_period_summary(room2, today);
  perform t.check((s->>'available_balance')::numeric = 300, 'reversal removes it from the fund');
  perform t.as_super();
  perform t.check((select count(*) from public.fund_transactions where source_id=cid) = 4, 'ledger keeps full history for corrected contribution (+500,-500,+400,-400)');
  perform t.check((select count(*) from public.activity_logs where entity_id = cid::text) >= 4, 'audit trail recorded for contribution lifecycle');

  -- monthly close with custom carry-forward on room 1
  perform t.as_user(A);
  perform t.fails(format('select public.close_month(%L,%L,''full'',null,9999)', room, today), 'stale expected balance blocks closing', 'changed');
  perform t.fails(format('select public.close_month(%L,%L,''custom'',99999)', room, today), 'carry-forward above balance rejected', 'exceed');
  perform public.close_month(room, today, 'custom', 3000, 3850);
  perform t.as_super();
  mon := date_trunc('month', today)::date;
  perform t.check((select carry_forward from public.monthly_periods where room_id=room and month=mon) = 3000, 'carry-forward stored (3000)');
  perform t.check((select unallocated from public.monthly_periods where room_id=room and month=mon) = 850, 'remainder unallocated (850)');
  perform t.check((select opening_balance from public.monthly_periods where room_id=room and month=mon + interval '1 month') = 3000, 'next month opens with 3000');
  perform t.check((select closed_by from public.monthly_periods where room_id=room and month=mon) = A, 'closing admin recorded');
  perform t.as_user(B);
  perform t.fails(format('select public.add_expense(%L,''late'',5,%L,%L,%L,''cash'')', room, cat_groc, today, B), 'closed month rejects new expense', 'closed');
  perform t.fails(format('select public.reverse_expense(%L,''try again'')', e1), 'closed month rejects reversal', 'closed');
  perform t.fails(format('select public.reopen_month(%L,''because'')', per), 'member cannot reopen', 'admin');
  perform t.as_user(A);
  perform t.fails(format('select public.reopen_month(%L,''x'')', per), 'reopen requires reason', 'reason');
  s := public.get_period_summary(room, today);
  perform t.check((s->>'available_balance')::numeric = 3850 and s->>'status' = 'closed', 'closed month figures unchanged');
  perform public.reopen_month(per, 'forgot a bill');
  perform t.as_super();
  perform t.check((select status from public.monthly_periods where id=per) = 'open', 'month reopened');
  perform t.check((select count(*) from public.activity_logs where room_id=room and action in ('closed','reopened')) = 2, 'close + reopen audited');
  perform t.check((select count(*) from public.notifications where room_id=room and type='month_closed') = 4, 'close notified the 4 other members');

  -- last admin protection
  perform t.as_user(A);
  perform t.fails(format('select public.update_member(%L,%L,''member'',''active'')', room, A), 'last admin cannot be demoted', 'at least one');
  perform public.update_member(room, E, 'member', 'inactive');
  perform t.as_super();
  perform t.check((select count(*) from public.contributions where user_id=E and room_id=room) = 1, 'history preserved after member deactivated');
  perform t.check((select count(*) from public.membership_history where room_id=room and user_id=E and event='deactivated') = 1, 'membership history recorded');
  perform t.as_user(E);
  perform t.check((select count(*) from public.expenses) = 0, 'deactivated member loses access');

  -- notifications
  perform t.as_user(C);
  perform t.check((select count(*) from public.notifications where type='expense_added') = 2, 'C notified of 2 new expenses');
  perform t.check((select count(*) from public.notifications) = (select count(*) from public.notifications where user_id = C), 'C only sees own notifications');
end $$;

select case when ok then 'PASS' else 'FAIL' end as r, name from t.results order by ok, name;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from t.results;
