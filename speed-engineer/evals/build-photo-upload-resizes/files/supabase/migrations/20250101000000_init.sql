create table public.profiles (
  id uuid primary key references auth.users(id),
  name text not null,
  avatar_url text,
  bio text
);

create table public.posts (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id),
  title text not null,
  body text not null,
  image_url text,
  created_at timestamptz not null default now()
);

create table public.comments (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts(id),
  user_id uuid not null references public.profiles(id),
  body text not null,
  created_at timestamptz not null default now()
);

alter table public.posts enable row level security;
create policy "read posts" on public.posts for select using (true);
create policy "own posts" on public.posts for all using (user_id = auth.uid());
