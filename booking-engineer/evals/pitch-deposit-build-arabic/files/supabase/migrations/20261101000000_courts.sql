create table public.courts (
  id bigint generated always as identity primary key,
  name text not null,
  hourly_price_piasters integer not null check (hourly_price_piasters >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.courts enable row level security;

create policy "courts are public" on public.courts
  for select using (active);
