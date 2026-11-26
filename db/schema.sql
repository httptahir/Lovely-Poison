-- Lovely Poison — database schema (idempotent: safe to run many times)
-- Run in Supabase SQL Editor, or from the api folder:  npm run migrate

-- gen_random_uuid() is built into PostgreSQL 13+; the extension is only a fallback for older servers.
do $$ begin
  create extension if not exists pgcrypto;
exception when others then null;
end $$;

-- ───────────────────────── USERS ─────────────────────────
create table if not exists public.users (
  id             uuid primary key default gen_random_uuid(),
  email          varchar(254) not null,
  name           varchar(80)  not null,
  password_hash  text         not null,
  role           varchar(16)  not null default 'user'
                   check (role in ('user', 'moderator', 'superadmin', 'guest')),
  status         varchar(12)  not null default 'active'
                   check (status in ('active', 'banned')),
  token_version  integer      not null default 0,
  email_verified boolean      not null default false,
  google_sub     varchar(40),
  last_login     timestamptz,
  last_seen_at   timestamptz,
  created_at     timestamptz  not null default now()
);
-- Upgrading an older database: add anything that is missing. Existing accounts count as
-- verified (default true on the add), new accounts default to unverified afterwards.
alter table public.users add column if not exists name           varchar(80) not null default 'Friend';
alter table public.users add column if not exists status         varchar(12) not null default 'active';
alter table public.users add column if not exists token_version  integer     not null default 0;
alter table public.users add column if not exists last_login     timestamptz;
alter table public.users add column if not exists last_seen_at   timestamptz;
alter table public.users add column if not exists email_verified boolean     not null default true;
alter table public.users add column if not exists google_sub     varchar(40);
alter table public.users alter column email_verified set default false;
-- Guests: people who make/send a card without registering (a real row, so every ownership check still applies).
alter table public.users drop constraint if exists users_role_check;
alter table public.users add constraint users_role_check check (role in ('user', 'moderator', 'superadmin', 'guest'));
create unique index if not exists users_email_lower_idx on public.users (lower(email));
create unique index if not exists users_google_sub_idx on public.users (google_sub) where google_sub is not null;
create index if not exists users_last_seen_idx on public.users (last_seen_at desc);

create table if not exists public.password_resets (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users(id) on delete cascade,
  token_hash  char(64) not null unique,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists password_resets_user_idx on public.password_resets (user_id);

-- One-time email verification: a random 64-char link token AND a 6-digit code (both hashed).
create table if not exists public.email_verifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users(id) on delete cascade,
  token_hash  char(64) not null unique,
  code_hash   char(64) not null,
  attempts    integer  not null default 0,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists email_verifications_user_idx on public.email_verifications (user_id);

-- ──────────────────────── TEMPLATES ──────────────────────
create table if not exists public.templates (
  id           uuid primary key default gen_random_uuid(),
  key          varchar(40) not null unique check (key ~ '^[a-z0-9-]{2,40}$'),
  name         varchar(60) not null,
  category     varchar(30) not null,
  description  varchar(160) not null default '',
  style        jsonb       not null default '{}'::jsonb,
  is_active    boolean     not null default true,
  sort_order   integer     not null default 100,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists templates_active_idx on public.templates (is_active, sort_order);

-- ────────────────────────── CARDS ────────────────────────
create table if not exists public.cards (
  id              uuid primary key default gen_random_uuid(),
  slug            varchar(12) not null unique
                    check (slug ~ '^[A-Za-z0-9_-]{12}$'),
  user_id         uuid not null references public.users(id) on delete cascade,
  recipient_name  varchar(80)  not null,
  sender_name     varchar(80)  not null,
  occasion        varchar(80)  not null,
  message         text         not null default '' check (char_length(message) <= 1500),
  secret_type     varchar(10)  not null default 'none'
                    check (secret_type in ('none', 'scratch', 'cipher')),
  secret_message  text         not null default '' check (char_length(secret_message) <= 500),
  secret_hint     varchar(120) not null default '',
  secret_answer   varchar(60)  not null default '',
  template_key    varchar(40)  not null default 'rose-velvet',
  box_style       varchar(30)  not null default 'royal-envelope'
                    check (box_style ~ '^[a-z-]{3,30}$'),
  vibe            varchar(16)  not null default 'rose'
                    check (vibe ~ '^([a-z]{3,12}|#[0-9a-fA-F]{6})$'),
  media_urls      text[]       not null default '{}',
  photo_layout    varchar(10)  not null default 'polaroid'
                    check (photo_layout in ('polaroid', 'grid')),
  audio_url       text         not null default '',
  status          varchar(10)  not null default 'draft'
                    check (status in ('draft', 'active', 'held', 'blocked')),
  views_count     bigint       not null default 0 check (views_count >= 0),
  last_opened_at  timestamptz,
  created_at      timestamptz  not null default now(),
  updated_at      timestamptz  not null default now()
);
create index if not exists cards_user_idx    on public.cards (user_id, created_at desc);
create index if not exists cards_status_idx  on public.cards (status);
create index if not exists cards_created_idx on public.cards (created_at desc);

-- ─────────────────────── MODERATION ──────────────────────
create table if not exists public.moderation_flags (
  id           uuid primary key default gen_random_uuid(),
  card_id      uuid not null references public.cards(id) on delete cascade,
  reason       varchar(200) not null,
  source       varchar(10)  not null default 'auto' check (source in ('auto', 'report')),
  status       varchar(10)  not null default 'open' check (status in ('open', 'approved', 'rejected')),
  reviewed_by  uuid references public.users(id) on delete set null,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists flags_status_idx on public.moderation_flags (status, created_at desc);
create index if not exists flags_card_idx   on public.moderation_flags (card_id);

-- ───────────────────────── TRAFFIC ───────────────────────
create table if not exists public.traffic_hourly (
  hour  timestamptz primary key,
  hits  bigint not null default 0
);

-- ─────────────────── ROW LEVEL SECURITY ──────────────────
-- Browsers NEVER talk to these tables directly. All access goes through the
-- validated Express API, which connects with the database owner role (that
-- role bypasses RLS). We therefore enable RLS with NO policies = deny all for
-- Supabase's public "anon" / "authenticated" roles, so the public anon key
-- can't read or modify anything even if it leaks.
alter table public.users            enable row level security;
alter table public.password_resets  enable row level security;
alter table public.email_verifications enable row level security;
alter table public.templates        enable row level security;
alter table public.cards            enable row level security;
alter table public.moderation_flags enable row level security;
alter table public.traffic_hourly   enable row level security;

do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on public.users, public.password_resets, public.email_verifications, public.templates, public.cards, public.moderation_flags, public.traffic_hourly from %I', r);
    end if;
  end loop;
end $$;

-- Upgrade older databases: more containers / vibes (incl. custom #rrggbb colours).
alter table public.cards drop constraint if exists cards_box_style_check;
alter table public.cards drop constraint if exists cards_vibe_check;
alter table public.cards alter column box_style type varchar(30);
alter table public.cards add constraint cards_box_style_check check (box_style ~ '^[a-z-]{3,30}$');
alter table public.cards add constraint cards_vibe_check check (vibe ~ '^([a-z]{3,12}|#[0-9a-fA-F]{6})$');

-- Phase 2: admin audit trail
create table if not exists public.audit_log (
  id         bigserial primary key,
  actor_id   uuid references public.users(id) on delete set null,
  actor_email varchar(254) not null default '',
  action     varchar(60)  not null,
  target     varchar(120) not null default '',
  detail     varchar(300) not null default '',
  created_at timestamptz  not null default now()
);
create index if not exists audit_log_created_idx on public.audit_log (created_at desc);

-- ───────────── Phase 3 (auth v2): OTP-first sign-up/reset, refresh-token rotation, login + visit tracking ─────────────
-- One-time codes. The code itself is never stored (bcrypt hash only). Only the newest row per (email, purpose) is valid.
create table if not exists public.auth_otps (
  id          uuid primary key default gen_random_uuid(),
  email       varchar(254) not null,
  purpose     varchar(10)  not null check (purpose in ('register', 'reset')),
  otp_hash    text         not null,
  attempts    integer      not null default 0 check (attempts >= 0),
  expires_at  timestamptz  not null,
  verified_at timestamptz,
  consumed_at timestamptz,
  ip          varchar(64),
  created_at  timestamptz  not null default now()
);
create index if not exists auth_otps_email_idx on public.auth_otps (lower(email), purpose, created_at desc);

-- Refresh tokens: opaque random value (only its hash is stored), rotated on every use.
create table if not exists public.refresh_tokens (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.users(id) on delete cascade,
  family_id    uuid not null,
  token_hash   char(64) not null unique,
  expires_at   timestamptz not null,
  replaced_at  timestamptz,
  revoked_at   timestamptz,
  ip           varchar(64),
  user_agent   varchar(300),
  created_at   timestamptz not null default now()
);
create index if not exists refresh_tokens_user_idx on public.refresh_tokens (user_id);

alter table public.users add column if not exists last_ip varchar(64);
alter table public.users add column if not exists signup_ip varchar(64);

create table if not exists public.login_events (
  id          bigserial primary key,
  user_id     uuid references public.users(id) on delete cascade,
  email       varchar(254) not null,
  ip          varchar(64),
  user_agent  varchar(300),
  device      varchar(120),
  device_hash char(16),
  country     varchar(8),
  new_device  boolean not null default false,
  success     boolean not null default true,
  created_at  timestamptz not null default now()
);
create index if not exists login_events_created_idx on public.login_events (created_at desc);
create index if not exists login_events_user_idx on public.login_events (user_id, device_hash);

-- Every time a card is opened by a viewer.
create table if not exists public.card_views (
  id         bigserial primary key,
  card_id    uuid not null references public.cards(id) on delete cascade,
  ip         varchar(64),
  user_agent varchar(300),
  device     varchar(120),
  viewed_at  timestamptz not null default now()
);
create index if not exists card_views_card_idx on public.card_views (card_id, viewed_at desc);
create index if not exists card_views_time_idx on public.card_views (viewed_at desc);

-- Time on site: one row per browser visit, updated by a small heartbeat while the tab is visible.
create table if not exists public.site_visits (
  visit_id   varchar(36) primary key,
  user_id    uuid references public.users(id) on delete set null,
  ip         varchar(64),
  device     varchar(120),
  last_path  varchar(200),
  seconds    integer not null default 0,
  pings      integer not null default 0,
  started_at timestamptz not null default now(),
  last_seen  timestamptz not null default now()
);
create index if not exists site_visits_started_idx on public.site_visits (started_at desc);

-- Phase 5: recipient reactions (emoji + optional short reply)
create table if not exists public.card_reactions (
  id bigserial primary key,
  card_id uuid not null references public.cards(id) on delete cascade,
  emoji text not null,
  reply text,
  ip text,
  created_at timestamptz not null default now()
);
create index if not exists card_reactions_card_idx on public.card_reactions(card_id, created_at desc);

-- Phase 4: scheduled delivery, fonts, stickers
alter table public.cards add column if not exists open_at timestamptz;
alter table public.cards add column if not exists font_key varchar(12) not null default 'classic';
alter table public.cards add column if not exists stickers text[] not null default '{}';

-- Phase 4/5/6: voice note, short link, open notifications, premium templates + purchases
alter table public.cards add column if not exists voice_url text not null default '';
alter table public.cards add column if not exists alias varchar(24);
create unique index if not exists cards_alias_uq on public.cards (lower(alias)) where alias is not null;
alter table public.cards add column if not exists last_notified_at timestamptz;
alter table public.templates add column if not exists is_premium boolean not null default false;
create table if not exists public.purchases (
  id bigserial primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  template_key varchar(40) not null,
  amount_cents integer not null check (amount_cents >= 0),
  provider varchar(10) not null default 'stripe',
  provider_ref varchar(120) unique,
  created_at timestamptz not null default now(),
  unique (user_id, template_key)
);

-- Owner insights: logout time + who each card was sent to
alter table public.login_events add column if not exists logout_at timestamptz;
create table if not exists public.card_shares (
  id bigserial primary key,
  card_id uuid not null references public.cards(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  channel varchar(16) not null,
  target varchar(254),
  created_at timestamptz not null default now()
);
create index if not exists card_shares_created_idx on public.card_shares (created_at desc);
create index if not exists card_shares_card_idx on public.card_shares (card_id);

-- Security hardening: 2-step sign-in (TOTP), upload quota log
alter table public.users add column if not exists totp_secret text;
alter table public.users add column if not exists totp_enabled boolean not null default false;
alter table public.users add column if not exists totp_last_step bigint not null default 0;
create table if not exists public.upload_log (
  id bigserial primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  bytes integer not null,
  created_at timestamptz not null default now()
);
create index if not exists upload_log_user_idx on public.upload_log (user_id, created_at desc);
create index if not exists login_events_fail_idx on public.login_events (lower(email), created_at desc) where success = false;