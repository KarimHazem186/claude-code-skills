create table public.tasks (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  assignee_id uuid references auth.users(id),
  title text not null,
  due_date date,
  status text not null default 'open'
);
