create table public.recipes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id),
  title text not null,
  steps text not null,
  created_at timestamptz not null default now()
);
