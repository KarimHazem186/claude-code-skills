create table public.clinics (id uuid primary key default gen_random_uuid(), name text not null);
create table public.appointments (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references public.clinics(id),
  patient_name text not null,
  starts_at timestamptz not null
);
