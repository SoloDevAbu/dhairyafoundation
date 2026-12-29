-- B04. Shared mutation audit for volunteer, CSR and camp administration.
create function public.audit_community_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs(actor_id,actor_role,action,entity_type,entity_id,before_state,after_state)
  values (auth.uid(),'admin',tg_table_name || '.' || lower(tg_op),tg_table_name,coalesce(new.id,old.id),
    case when tg_op <> 'INSERT' then jsonb_strip_nulls(jsonb_build_object(
      'status',to_jsonb(old)->'status','featured',to_jsonb(old)->'featured','published',to_jsonb(old)->'published')) end,
    case when tg_op <> 'DELETE' then jsonb_strip_nulls(jsonb_build_object(
      'status',to_jsonb(new)->'status','featured',to_jsonb(new)->'featured','published',to_jsonb(new)->'published')) end);
  return null;
end $$;
revoke all on function public.audit_community_change() from public, anon, authenticated;

create sequence public.volunteer_reference start 1001;
create table public.volunteer_applications (
  id uuid primary key default gen_random_uuid(),
  reference text unique not null default 'VOL-' || nextval('public.volunteer_reference'),
  user_id uuid references public.profiles(id) on delete set null,
  full_name text not null check(length(trim(full_name)) between 2 and 120),
  email text not null check(length(email)<=254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
  phone text not null check(phone ~ '^[+]91[6-9][0-9]{9}$'),
  date_of_birth date not null check(isfinite(date_of_birth) and date_of_birth + interval '18 years' <= (now() at time zone 'Asia/Kolkata')::date),
  city text not null check(length(trim(city)) between 2 and 120),
  occupation text check(length(occupation)<=120),
  interests text[] not null check(cardinality(interests) between 1 and 7 and interests <@
    array['blood_camps','ambulance_support','medical_aid','awareness','social_media','fundraising','office_support']),
  availability text not null check(availability in ('weekdays','weekends','both','events_only')),
  motivation text not null check(length(trim(motivation)) between 20 and 1000),
  consent boolean not null check(consent),
  consent_at timestamptz not null default now(),
  status text not null default 'pending' check(status in ('pending','approved','rejected')),
  admin_notes text check(length(admin_notes)<=2000),
  reviewed_by uuid references public.profiles on delete set null,
  reviewed_at timestamptz,
  certificate_no text unique,
  certificate_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(status='approved' or (certificate_no is null and certificate_sent_at is null))
);
create unique index volunteer_active_phone on public.volunteer_applications(phone) where status <> 'rejected';
create unique index volunteer_active_email on public.volunteer_applications(lower(email)) where status <> 'rejected';
create index volunteer_queue on public.volunteer_applications(status,created_at desc);
alter table public.volunteer_applications enable row level security;
revoke all on public.volunteer_applications from public, anon, authenticated;
grant select on public.volunteer_applications to authenticated;
create policy volunteer_admin on public.volunteer_applications for select to authenticated using ((select public.auth_is_admin()));
create trigger volunteer_time before update on public.volunteer_applications for each row execute function public.set_updated_at();
create trigger volunteer_audit after update of status,admin_notes on public.volunteer_applications for each row execute function public.audit_community_change();

create function public.create_volunteer_application(p_data jsonb,p_user_id uuid default null) returns jsonb
language sql security definer set search_path='' as $$
  insert into public.volunteer_applications(user_id,full_name,email,phone,date_of_birth,city,occupation,interests,availability,motivation,consent)
  values(p_user_id,p_data->>'full_name',lower(p_data->>'email'),p_data->>'phone',(p_data->>'date_of_birth')::date,
    p_data->>'city',p_data->>'occupation',array(select jsonb_array_elements_text(p_data->'interests')),
    p_data->>'availability',p_data->>'motivation',(p_data->>'consent')::boolean)
  returning jsonb_build_object('id',id,'reference',reference,'status',status)
$$;
revoke all on function public.create_volunteer_application(jsonb,uuid) from public, anon, authenticated;
grant execute on function public.create_volunteer_application(jsonb,uuid) to service_role;

create function public.admin_review_volunteer_application(p_id uuid,p_status text,p_notes text default null)
returns public.volunteer_applications language plpgsql security definer set search_path='' as $$
declare result public.volunteer_applications;
begin
  if not public.auth_is_admin() then raise exception '[FORBIDDEN] Admin required'; end if;
  if p_status is null or p_status not in ('approved','rejected') then raise exception '[VALIDATION_ERROR] Invalid decision'; end if;
  update public.volunteer_applications set status=p_status,admin_notes=coalesce(p_notes,admin_notes),
    reviewed_by=auth.uid(),reviewed_at=now() where id=p_id and status='pending' returning * into result;
  if not found then raise exception '[INVALID_STATE_TRANSITION] Pending application required'; end if;
  return result;
end $$;
revoke all on function public.admin_review_volunteer_application(uuid,text,text) from public,anon;
grant execute on function public.admin_review_volunteer_application(uuid,text,text) to authenticated;

create function public.admin_update_volunteer_notes(p_id uuid,p_notes text)
returns public.volunteer_applications language plpgsql security definer set search_path='' as $$
declare result public.volunteer_applications;
begin
  if not public.auth_is_admin() then raise exception '[FORBIDDEN] Admin required'; end if;
  update public.volunteer_applications set admin_notes=p_notes where id=p_id returning * into result;
  if not found then raise exception '[NOT_FOUND] Application missing'; end if;
  return result;
end $$;
revoke all on function public.admin_update_volunteer_notes(uuid,text) from public,anon;
grant execute on function public.admin_update_volunteer_notes(uuid,text) to authenticated;
