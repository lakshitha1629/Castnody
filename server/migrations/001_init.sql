create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table logins (
  token_hash text primary key,
  user_id uuid not null references users on delete cascade,
  expires_at timestamptz not null
);

create table streams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  access text not null default 'public' check (access in ('public', 'protected')),
  enabled boolean not null default true,
  max_bitrate_kbps integer,
  max_viewers integer,
  allowed_ips text[] not null default '{}',
  key_enc text not null,
  -- bumped to invalidate every playback token issued so far
  token_version integer not null default 1,
  created_at timestamptz not null default now(),

  -- everything below is written by the worker
  status text not null default 'ready'
    check (status in ('ready', 'publishing', 'live', 'offline', 'error')),
  error text,
  live_since timestamptz,
  last_active_at timestamptz,
  last_segment_at timestamptz,
  bitrate_kbps integer,
  video text,
  audio text,
  width integer,
  height integer
);

-- stream_id is null for server-wide events, actor is null for system events
create table events (
  id bigint generated always as identity primary key,
  stream_id uuid references streams on delete cascade,
  level text not null default 'info' check (level in ('info', 'warn', 'error')),
  message text not null,
  actor text,
  at timestamptz not null default now()
);
create index events_stream_at on events (stream_id, at desc);
create index events_at on events (at desc);

create table stream_metrics (
  stream_id uuid not null references streams on delete cascade,
  minute timestamptz not null,
  ingress_bytes bigint not null default 0,
  egress_bytes bigint not null default 0,
  peak_viewers integer not null default 0,
  live_seconds integer not null default 0,
  primary key (stream_id, minute)
);
create index stream_metrics_minute on stream_metrics (minute);

create table playback_sessions (
  id text primary key,
  stream_id uuid not null references streams on delete cascade,
  started_at timestamptz not null,
  last_seen_at timestamptz not null,
  bytes bigint not null default 0
);
create index playback_sessions_seen on playback_sessions (stream_id, last_seen_at);

create table host_metrics (
  at timestamptz primary key default now(),
  cpu_percent real not null,
  load1 real not null,
  mem_used bigint not null,
  mem_total bigint not null,
  disk_used bigint not null,
  disk_total bigint not null
);
