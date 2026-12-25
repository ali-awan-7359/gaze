export const SCHEMA = `
create table if not exists sites (
  id text primary key,
  name text not null,
  origin text,
  secret_hash text not null unique,
  created_at timestamptz not null default now()
);
create table if not exists sessions (
  id uuid primary key,
  site_id text not null references sites(id) on delete cascade,
  source text not null check (source in ('webcam', 'pointer')),
  error_px int not null,
  wide boolean not null,
  started_at timestamptz not null default now()
);
create index if not exists sessions_site on sessions(site_id);
create table if not exists layouts (
  site_id text not null references sites(id) on delete cascade,
  path text not null,
  wide boolean not null,
  w int not null,
  h int not null,
  areas jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (site_id, path, wide)
);
create table if not exists looks (
  id bigint generated always as identity primary key,
  session_id uuid not null references sessions(id) on delete cascade,
  path text not null,
  area text not null,
  u real not null,
  v real not null,
  ms int not null
);
create index if not exists looks_session on looks(session_id, path);
insert into sites (id, name, origin, secret_hash)
values ('demo', 'The demo page', null, '2a97516c354b68848cdbd8f54a226a0a55b21ed138e207ad6c5cbb9c00aa5aea')
on conflict do nothing;
`;
