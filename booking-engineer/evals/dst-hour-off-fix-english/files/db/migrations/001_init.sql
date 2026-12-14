create table doctors (
  id serial primary key,
  name text not null
);

create table appointments (
  id serial primary key,
  doctor_id integer not null references doctors(id),
  patient_name text not null,
  patient_phone text not null,
  starts_at timestamp without time zone not null,
  ends_at timestamp without time zone not null,
  status text not null default 'confirmed',
  reminder_sent boolean not null default false,
  created_at timestamptz not null default now()
);

create index appointments_doctor_start on appointments (doctor_id, starts_at);
