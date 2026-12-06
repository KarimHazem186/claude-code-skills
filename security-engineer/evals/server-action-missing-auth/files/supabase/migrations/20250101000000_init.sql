create table public.posts (
  id bigint generated always as identity primary key,
  author_id uuid not null references auth.users(id),
  title text not null,
  body text not null,
  published boolean not null default false
);
alter table public.posts enable row level security;
create policy "read published" on public.posts for select using (published or author_id = (select auth.uid()));
