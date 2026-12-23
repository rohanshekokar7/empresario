-- Empresario Backend Schema for Supabase
-- Tables: otp_verifications, registrations, contact_messages

create extension if not exists pgcrypto;

create table if not exists public.otp_verifications (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  otp_hash text not null,
  verified boolean not null default false,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_otp_verifications_email_created
  on public.otp_verifications (lower(email), created_at desc);

create table if not exists public.registrations (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  full_name text not null default '',
  personal_email text not null default '',
  phone text not null default '',
  organization text not null default '',
  city text not null default '',
  startup_name text not null default '',
  website text default '',
  industry text not null default '',
  social_impact text not null default '',
  iitkgp_affiliation text not null default '',
  ai_ml_core text not null default '',
  tis text not null default '',
  problem text not null default '',
  solution text not null default '',
  market text not null default '',
  traction text not null default '',
  revenue text not null default '',
  extra text default '',
  status text not null default 'submitted' check (status in ('draft', 'submitted')),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_registrations_email
  on public.registrations (lower(email));

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  comment text default '',
  source_page text default '',
  created_at timestamptz not null default now()
);

-- Enable RLS on all tables; Edge Functions use service_role key
alter table public.otp_verifications enable row level security;
alter table public.registrations enable row level security;
alter table public.contact_messages enable row level security;
