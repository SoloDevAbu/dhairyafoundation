-- B05. Offline receipts only.
create sequence public.csr_reference start 1001;
create table public.csr_requests (
  id uuid primary key default gen_random_uuid(),
  reference text unique not null default 'CSR-' || nextval('public.csr_reference'),
  company_name text not null check(length(trim(company_name)) between 1 and 160),
  contact_person text not null check(length(trim(contact_person)) between 1 and 120),
  email text not null check(length(email)<=254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
  phone text not null check(phone ~ '^[+]91[6-9][0-9]{9}$'),
  amount_paise bigint not null check(amount_paise between 100 and 9007199254740991),
  message text check(length(message)<=2000),
  status text not null default 'new' check(status in ('new','in_discussion','received','declined')),
  admin_notes text check(length(admin_notes)<=2000),
  received_amount_paise bigint check(received_amount_paise between 1 and 9007199254740991),
  received_on date check(isfinite(received_on) and received_on <= (now() at time zone 'Asia/Kolkata')::date),
  bank_reference text unique check(bank_reference ~ '^[A-Z0-9-]{1,64}$'),
  handled_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(num_nonnulls(received_amount_paise,received_on,bank_reference) = case when status='received' then 3 else 0 end)
);
create index csr_queue on public.csr_requests(status,created_at desc);
alter table public.csr_requests enable row level security;
revoke all on public.csr_requests from public,anon,authenticated;
grant select on public.csr_requests to authenticated;
create policy csr_admin on public.csr_requests for select to authenticated using ((select public.auth_is_admin()));
create trigger csr_time before update on public.csr_requests for each row execute function public.set_updated_at();
create trigger csr_audit after update of status,admin_notes on public.csr_requests for each row execute function public.audit_community_change();

create function public.create_csr_request(p_data jsonb) returns jsonb
language sql security definer set search_path='' as $$
  insert into public.csr_requests(company_name,contact_person,email,phone,amount_paise,message)
  values(p_data->>'company_name',p_data->>'contact_person',lower(p_data->>'email'),p_data->>'phone',
    (p_data->>'amount')::bigint*100,p_data->>'message')
  returning jsonb_build_object('id',id,'reference',reference,'status',status)
$$;
revoke all on function public.create_csr_request(jsonb) from public, anon, authenticated;
grant execute on function public.create_csr_request(jsonb) to service_role;

create function public.admin_update_csr_request(p_id uuid,p_status text,p_notes text default null)
returns public.csr_requests language plpgsql security definer set search_path='' as $$
declare result public.csr_requests;
begin
  if not public.auth_is_admin() then raise exception '[FORBIDDEN] Admin required'; end if;
  update public.csr_requests set status=p_status,admin_notes=coalesce(p_notes,admin_notes),handled_by=auth.uid()
  where id=p_id and (status=p_status or (status='new' and p_status='in_discussion')
    or (status in ('new','in_discussion') and p_status='declined')) returning * into result;
  if not found then raise exception '[INVALID_STATE_TRANSITION] Invalid CSR update'; end if;
  return result;
end $$;
revoke all on function public.admin_update_csr_request(uuid,text,text) from public,anon;
grant execute on function public.admin_update_csr_request(uuid,text,text) to authenticated;

create function public.admin_record_csr_payment(p_id uuid,p_received_amount_paise bigint,p_received_on date,p_bank_reference text)
returns public.csr_requests language plpgsql security definer set search_path='' as $$
declare result public.csr_requests;
begin
  if not public.auth_is_admin() then raise exception '[FORBIDDEN] Admin required'; end if;
  update public.csr_requests set status='received',received_amount_paise=p_received_amount_paise,
    received_on=p_received_on,bank_reference=upper(trim(p_bank_reference)),handled_by=auth.uid()
  where id=p_id and status='in_discussion' returning * into result;
  if not found then raise exception '[INVALID_STATE_TRANSITION] Request must be in discussion'; end if;
  return result;
end $$;
revoke all on function public.admin_record_csr_payment(uuid,bigint,date,text) from public,anon;
grant execute on function public.admin_record_csr_payment(uuid,bigint,date,text) to authenticated;
