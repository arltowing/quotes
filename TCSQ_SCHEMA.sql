-- TCS Quote Online - database schema (PostgreSQL / Neon)
-- Safe to run more than once. All tables use the tcsq_ prefix so they never touch the Marketplace tables.

create table if not exists tcsq_users (
  id bigserial primary key,
  email text not null unique,
  display_name text,
  google_subject text unique,
  role text not null default 'staff' check (role in ('owner','staff')),
  status text not null default 'active' check (status in ('active','disabled')),
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

create table if not exists tcsq_sessions (
  id text primary key,
  user_id bigint not null references tcsq_users(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index if not exists idx_tcsq_sessions_user on tcsq_sessions(user_id);

create table if not exists tcsq_settings (
  id integer primary key check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by text
);

create table if not exists tcsq_counters (
  year integer primary key,
  last_seq integer not null default 0
);

create table if not exists tcsq_customers (
  id text primary key,
  name text not null,
  company text,
  phone text,
  phone_norm text,
  email text,
  id_number text,
  vat_number text,
  billing_address text,
  notes text,
  archived integer not null default 0,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_tcsq_customers_name on tcsq_customers(name);
create index if not exists idx_tcsq_customers_phone on tcsq_customers(phone_norm);

create table if not exists tcsq_quotes (
  id text primary key,
  client_ref text unique,
  year integer not null,
  seq integer not null,
  revision integer not null default 1,
  quote_no text not null unique,
  status text not null default 'Draft',
  customer_id text references tcsq_customers(id),
  customer jsonb not null default '{}'::jsonb,
  vehicle jsonb not null default '{}'::jsonb,
  route jsonb not null default '{}'::jsonb,
  pricing jsonb not null default '{}'::jsonb,
  lines jsonb not null default '[]'::jsonb,
  totals jsonb not null default '{}'::jsonb,
  total_amount numeric(12,2) not null default 0,
  notes text,
  company jsonb,
  issue_date text,
  valid_until text,
  revision_of text,
  share_token text unique,
  token_expires text,
  sent_at timestamptz,
  responded_at timestamptz,
  responded_by text,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (year, seq, revision)
);
create index if not exists idx_tcsq_quotes_status on tcsq_quotes(status);
create index if not exists idx_tcsq_quotes_created on tcsq_quotes(created_at);
create index if not exists idx_tcsq_quotes_customer on tcsq_quotes(customer_id);

create table if not exists tcsq_audit (
  id bigserial primary key,
  user_email text,
  action text not null,
  entity text,
  entity_id text,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_tcsq_audit_created on tcsq_audit(created_at);

-- First owner. More people are added inside the app (Users screen), not here.
insert into tcsq_users (email, display_name, role) values
  ('janes.vanwyk@gmail.com', 'Owner', 'owner'),
  ('arltowing0@gmail.com', 'Owner', 'owner'),
  ('wykiesautomation@gmail.com', 'Owner', 'owner')
on conflict (email) do nothing;

insert into tcsq_settings (id, data) values (1, '{}'::jsonb)
on conflict (id) do nothing;
