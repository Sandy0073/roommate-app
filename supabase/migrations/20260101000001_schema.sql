-- RoomMate: normalized schema. Money is numeric(12,2); timestamps are timestamptz (UTC).
create schema if not exists private;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 80),
  email text not null,
  phone text check (char_length(phone) <= 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 60),
  description text check (char_length(description) <= 500),
  code text not null unique,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  monthly_contribution numeric(12,2) not null default 800 check (monthly_contribution >= 0),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  timezone text not null default 'Asia/Kolkata',
  allow_member_income boolean not null default true,
  status text not null default 'active' check (status in ('active','archived'))
);

create table public.room_members (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id),
  user_id uuid not null references public.profiles(id),
  role text not null default 'member' check (role in ('admin','member')),
  status text not null default 'active' check (status in ('active','inactive')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  unique (room_id, user_id)
);
create index on public.room_members (user_id, status);

create table public.membership_history (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id),
  user_id uuid not null references public.profiles(id),
  event text not null check (event in ('joined','deactivated','reactivated','role_changed')),
  role text not null,
  actor_id uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index on public.membership_history (room_id, user_id, created_at);

create table public.room_invitations (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id),
  code text not null unique,
  email text,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  max_uses int not null default 1 check (max_uses between 1 and 50),
  uses int not null default 0,
  revoked_at timestamptz
);
create index on public.room_invitations (room_id);

create table private.join_attempts (
  user_id uuid not null,
  attempted_at timestamptz not null default now()
);
create index on private.join_attempts (user_id, attempted_at);

create table public.monthly_periods (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id),
  month date not null check (extract(day from month) = 1),
  status text not null default 'open' check (status in ('open','closed')),
  opening_balance numeric(12,2) not null default 0,
  contribution_amount numeric(12,2) not null,
  closing_balance numeric(12,2),
  carry_forward numeric(12,2),
  unallocated numeric(12,2),
  closed_by uuid references public.profiles(id),
  closed_at timestamptz,
  reopened_by uuid references public.profiles(id),
  reopened_at timestamptz,
  reopen_reason text,
  closing_report jsonb,
  created_at timestamptz not null default now(),
  unique (room_id, month),
  unique (id, room_id)
);

-- What each member is expected to pay for a month (snapshot, so history survives changes).
create table public.period_dues (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null,
  period_id uuid not null,
  user_id uuid not null,
  expected_amount numeric(12,2) not null check (expected_amount >= 0),
  updated_at timestamptz not null default now(),
  unique (period_id, user_id),
  foreign key (period_id, room_id) references public.monthly_periods(id, room_id),
  foreign key (room_id, user_id) references public.room_members(room_id, user_id)
);
create index on public.period_dues (room_id);

create table public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references public.rooms(id),   -- null = built-in category
  name text not null check (char_length(trim(name)) between 2 and 40),
  is_active boolean not null default true,
  sort_order int not null default 100,
  created_at timestamptz not null default now()
);
create unique index on public.expense_categories (coalesce(room_id,'00000000-0000-0000-0000-000000000000'::uuid), lower(name));

insert into public.expense_categories (name, sort_order) values
 ('Groceries',1),('Vegetables',2),('Milk',3),('Water',4),('Electricity',5),('Gas',6),
 ('Cleaning',7),('Maintenance',8),('Internet',9),('Household items',10),('Other',11);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id),
  period_id uuid not null,
  title text not null check (char_length(trim(title)) between 1 and 100),
  amount numeric(12,2) not null check (amount > 0),
  category_id uuid not null references public.expense_categories(id),
  expense_date date not null,
  paid_by uuid not null,
  payment_method text not null check (payment_method in ('cash','upi','bank_transfer','other')),
  description text check (char_length(description) <= 1000),
  notes text check (char_length(notes) <= 1000),
  status text not null default 'confirmed' check (status in ('confirmed','reversed')),
  reversed_by uuid references public.profiles(id),
  reversed_at timestamptz,
  reversal_reason text,
  client_request_id uuid not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now(),
  unique (created_by, client_request_id),
  unique (id, room_id),
  foreign key (period_id, room_id) references public.monthly_periods(id, room_id),
  foreign key (room_id, paid_by) references public.room_members(room_id, user_id)
);
create index on public.expenses (room_id, expense_date desc, created_at desc);
create index on public.expenses (period_id);
create index on public.expenses (room_id, category_id);

create table public.expense_receipts (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null,
  expense_id uuid not null,
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null,
  size_bytes int not null check (size_bytes > 0 and size_bytes <= 5242880),
  uploaded_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  foreign key (expense_id, room_id) references public.expenses(id, room_id)
);
create index on public.expense_receipts (expense_id);

create table public.contributions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id),
  period_id uuid not null,          -- month the contribution is FOR
  posted_period_id uuid not null,   -- month whose fund receives the money
  user_id uuid not null,
  amount numeric(12,2) not null check (amount > 0),
  paid_on date not null,
  payment_method text not null check (payment_method in ('cash','upi','bank_transfer','other')),
  note text check (char_length(note) <= 500),
  status text not null check (status in ('pending','confirmed','reversed')),
  status_reason text,
  confirmed_by uuid references public.profiles(id),
  confirmed_at timestamptz,
  client_request_id uuid not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now(),
  unique (created_by, client_request_id),
  foreign key (period_id, room_id) references public.monthly_periods(id, room_id),
  foreign key (posted_period_id, room_id) references public.monthly_periods(id, room_id),
  foreign key (room_id, user_id) references public.room_members(room_id, user_id)
);
create index on public.contributions (period_id, user_id);
create index on public.contributions (posted_period_id);
create index on public.contributions (room_id, paid_on desc);

create table public.income_transactions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id),
  period_id uuid not null,
  title text not null check (char_length(trim(title)) between 1 and 100),
  amount numeric(12,2) not null check (amount > 0),
  category text not null check (category in ('refund','cashback','shared_income','returned_deposit','other')),
  income_date date not null,
  description text check (char_length(description) <= 1000),
  received_by uuid not null,
  payment_method text not null check (payment_method in ('cash','upi','bank_transfer','other')),
  status text not null default 'confirmed' check (status in ('confirmed','reversed')),
  status_reason text,
  client_request_id uuid not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now(),
  unique (created_by, client_request_id),
  foreign key (period_id, room_id) references public.monthly_periods(id, room_id),
  foreign key (room_id, received_by) references public.room_members(room_id, user_id)
);
create index on public.income_transactions (period_id);
create index on public.income_transactions (room_id, income_date desc);

-- Append-only common-fund ledger, written only by triggers.
create table public.fund_transactions (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms(id),
  period_id uuid not null,
  source_type text not null check (source_type in ('contribution','income','expense')),
  source_id uuid not null,
  amount numeric(12,2) not null,    -- signed: expenses negative
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  foreign key (period_id, room_id) references public.monthly_periods(id, room_id)
);
create index on public.fund_transactions (period_id, source_type);
create index on public.fund_transactions (source_id);

-- Rent: completely independent of the common fund (no ledger entries).
create table public.rent_settings (
  room_id uuid primary key references public.rooms(id),
  monthly_rent numeric(12,2) not null check (monthly_rent >= 0),
  due_day int not null default 5 check (due_day between 1 and 28),
  owner_name text check (char_length(owner_name) <= 80),
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

create table public.rent_shares (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id),
  month date not null check (extract(day from month) = 1),
  user_id uuid not null,
  share_amount numeric(12,2) not null check (share_amount >= 0),
  updated_at timestamptz not null default now(),
  unique (room_id, month, user_id),
  foreign key (room_id, user_id) references public.room_members(room_id, user_id)
);

-- Rent collection between members (includes reimbursements to whoever paid the owner).
create table public.rent_contributions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id),
  month date not null check (extract(day from month) = 1),
  user_id uuid not null,
  collected_by uuid not null,
  amount numeric(12,2) not null check (amount > 0),
  paid_on date not null,
  payment_method text not null check (payment_method in ('cash','upi','bank_transfer','other')),
  note text check (char_length(note) <= 500),
  receipt_path text,
  status text not null default 'confirmed' check (status in ('confirmed','reversed')),
  status_reason text,
  client_request_id uuid not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (created_by, client_request_id),
  foreign key (room_id, user_id) references public.room_members(room_id, user_id),
  foreign key (room_id, collected_by) references public.room_members(room_id, user_id)
);
create index on public.rent_contributions (room_id, month);

-- Money actually paid to the owner.
create table public.rent_payments (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id),
  month date not null check (extract(day from month) = 1),
  paid_by uuid not null,
  amount numeric(12,2) not null check (amount > 0),
  paid_on date not null,
  payment_method text not null check (payment_method in ('cash','upi','bank_transfer','other')),
  note text check (char_length(note) <= 500),
  receipt_path text,
  status text not null default 'confirmed' check (status in ('confirmed','reversed')),
  status_reason text,
  client_request_id uuid not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (created_by, client_request_id),
  foreign key (room_id, paid_by) references public.room_members(room_id, user_id)
);
create index on public.rent_payments (room_id, month);

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id),
  category_id uuid not null references public.expense_categories(id),
  month date not null check (extract(day from month) = 1), -- effective from this month onwards
  amount numeric(12,2) not null check (amount >= 0),       -- 0 = no budget
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now(),
  unique (room_id, category_id, month)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id),
  user_id uuid not null references public.profiles(id),
  actor_id uuid references public.profiles(id),
  type text not null,
  title text not null,
  body text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications (user_id, room_id, created_at desc);

create table public.activity_logs (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms(id),
  actor_id uuid references public.profiles(id),
  action text not null,
  entity_type text not null,
  entity_id text,
  old_values jsonb,
  new_values jsonb,
  created_at timestamptz not null default now()
);
create index on public.activity_logs (room_id, created_at desc);
