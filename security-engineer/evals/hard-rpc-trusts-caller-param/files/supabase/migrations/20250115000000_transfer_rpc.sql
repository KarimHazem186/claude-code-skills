-- Moves credits between wallets. SECURITY DEFINER because users can't update wallets directly.
create or replace function public.transfer_credits(from_user uuid, to_user uuid, amount int)
returns void
language plpgsql
security definer
as $$
begin
  update public.wallets set balance = balance - amount where user_id = from_user;
  update public.wallets set balance = balance + amount where user_id = to_user;
end;
$$;
