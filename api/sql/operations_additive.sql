-- REVIEW BEFORE RUNNING: creates new tables only; does not alter existing tables.
-- If your existing schema has equivalent tables, adapt routes instead of running this.
create extension if not exists pgcrypto;
create table if not exists public.housekeeping_tasks (
 id uuid primary key default gen_random_uuid(), room_number integer not null check(room_number between 100 and 9999),
 status text not null default 'pending' check(status in ('pending','in_progress','completed')),
 notes text not null default '', created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.lost_found_items (
 id uuid primary key default gen_random_uuid(), item_name text not null, description text not null default '',
 location_found text not null, status text not null default 'stored' check(status in ('stored','claimed','disposed')),
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.incident_reports (
 id uuid primary key default gen_random_uuid(), title text not null, description text not null,
 location text not null, status text not null default 'open' check(status in ('open','reviewing','closed')),
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now()
);
alter table public.housekeeping_tasks enable row level security;
alter table public.lost_found_items enable row level security;
alter table public.incident_reports enable row level security;
-- No public/anon/authenticated policies: access through authenticated, role-checked server only.
