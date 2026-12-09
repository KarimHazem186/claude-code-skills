create table otp_codes (
  id bigserial primary key,
  phone text not null,
  code text not null,
  created_at timestamptz not null default now()
);
