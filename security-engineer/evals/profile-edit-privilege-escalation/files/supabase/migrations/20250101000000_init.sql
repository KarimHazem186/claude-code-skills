create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text,
  avatar_url text,
  bio text,
  is_admin boolean not null default false,
  plan text not null default 'free',
  credits int not null default 10
);

alter table public.profiles enable row level security;
create policy "read own profile" on public.profiles for select to authenticated
  using (id = (select auth.uid()));
