-- B03. All applicant access is through narrow service operations.
create table public.medical_aid_reference_counters (
  year integer primary key, last_number bigint not null check(last_number > 0)
);
create table public.medical_aid_applications (
  id uuid primary key default gen_random_uuid(),
  reference text unique not null,
  user_id uuid references public.profiles on delete set null,
  applicant_name text not null,
  relation text not null check(relation in ('Self','Parent','Spouse','Child','Sibling','Other relative','Other')),
  phone text not null check(phone ~ '^\+91[6-9][0-9]{9}$'),
  alt_phone text, email text, city text not null, address text not null,
  patient_name text not null, patient_age integer not null check(patient_age between 0 and 120),
  patient_gender text not null check(patient_gender in ('Female','Male','Other')),
  diagnosis text not null, admission_status text not null check(admission_status in ('admitted','scheduled')),
  hospital_name text not null, hospital_city text not null, treating_doctor text not null,
  estimated_cost_paise bigint not null check(estimated_cost_paise >= 100000),
  monthly_income_paise bigint not null check(monthly_income_paise >= 0),
  family_members integer not null check(family_members between 1 and 30),
  amount_requested_paise bigint not null check(amount_requested_paise between 100000 and estimated_cost_paise),
  other_support text,
  hospital_accepts_transfer boolean not null check(hospital_accepts_transfer),
  information_true boolean not null check(information_true),
  verification_consent boolean not null check(verification_consent),
  consent_at timestamptz not null default now(),
  status text not null default 'new' check(status in
    ('new','under_verification','committee_review','approved','partially_approved','rejected','paid','closed')),
  urgency text not null default 'normal' check(urgency in ('normal','urgent')),
  checklist jsonb not null default '{}',
  decision text check(decision in ('approved','partially_approved','rejected')),
  decision_notes text,
  approved_amount_paise bigint check(approved_amount_paise between 1 and amount_requested_paise),
  paid_amount_paise bigint check(paid_amount_paise > 0 and paid_amount_paise = approved_amount_paise),
  bank_reference text unique, paid_on date,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index aid_cases_queue on public.medical_aid_applications(status, created_at desc);
create index aid_cases_user on public.medical_aid_applications(user_id);
create trigger aid_cases_updated before update on public.medical_aid_applications
  for each row execute function public.set_updated_at();

create table public.medical_aid_documents (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.medical_aid_applications on delete cascade,
  kind text not null check(kind in ('cost_estimate','medical_reports','id_income_proof')),
  storage_path text unique not null, file_name text not null,
  mime_type text not null check(mime_type in ('application/pdf','image/jpeg','image/png','image/webp')),
  size_bytes integer not null check(size_bytes between 1 and 5242880),
  status text not null default 'pending' check(status in ('pending','verified','rejected','superseded')),
  replaces_id uuid unique references public.medical_aid_documents,
  replacement_hash bytea, expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index aid_documents_case on public.medical_aid_documents(application_id, status);

alter table public.medical_aid_reference_counters enable row level security;
alter table public.medical_aid_applications enable row level security;
alter table public.medical_aid_documents enable row level security;
revoke all on public.medical_aid_applications, public.medical_aid_documents,
  public.medical_aid_reference_counters from public, anon, authenticated;
grant select on public.medical_aid_applications, public.medical_aid_documents to authenticated;
grant select on public.medical_aid_applications, public.medical_aid_documents to service_role;
create policy aid_admin_cases on public.medical_aid_applications for select to authenticated
  using ((select public.auth_is_admin()));
create policy aid_admin_files on public.medical_aid_documents for select to authenticated
  using ((select public.auth_is_admin()));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('medical-aid-documents','medical-aid-documents',false,5242880,
        array['application/pdf','image/jpeg','image/png','image/webp']);
create policy aid_admin_storage on storage.objects for select to authenticated
  using (bucket_id='medical-aid-documents' and (select public.auth_is_admin()));

create function public.create_medical_aid_application(p_form jsonb, p_documents jsonb, p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  y integer := extract(year from now() at time zone 'Asia/Kolkata');
  n bigint;
  app medical_aid_applications%rowtype;
begin
  if p_documents is null or jsonb_typeof(p_documents) <> 'array' or
     (select count(*) filter(where d->>'kind'='cost_estimate') <> 1
      or count(*) filter(where d->>'kind'='medical_reports') not between 1 and 5
      or count(*) filter(where d->>'kind'='id_income_proof') not between 1 and 5
      from jsonb_array_elements(p_documents) d)
  then raise exception '[VALIDATION_ERROR] Required files missing.'; end if;
  insert into medical_aid_reference_counters as c values (y,1)
    on conflict(year) do update set last_number=c.last_number+1 returning last_number into n;
  insert into medical_aid_applications(reference,user_id,applicant_name,relation,phone,alt_phone,
    email,city,address,patient_name,patient_age,patient_gender,diagnosis,admission_status,
    hospital_name,hospital_city,treating_doctor,estimated_cost_paise,monthly_income_paise,
    family_members,amount_requested_paise,other_support,hospital_accepts_transfer,information_true,verification_consent)
  values ('AID-'||y||'-'||lpad(n::text,greatest(4,length(n::text)),'0'),p_user_id,
    p_form->>'applicant_name',p_form->>'relation',p_form->>'phone',p_form->>'alt_phone',
    p_form->>'email',p_form->>'city',p_form->>'address',p_form->>'patient_name',
    (p_form->>'patient_age')::int,p_form->>'patient_gender',p_form->>'diagnosis',p_form->>'admission_status',
    p_form->>'hospital_name',p_form->>'hospital_city',p_form->>'treating_doctor',
    (p_form->>'estimated_cost')::bigint*100,(p_form->>'monthly_income')::bigint*100,
    (p_form->>'family_members')::int,(p_form->>'amount_requested')::bigint*100,p_form->>'other_support',
    (p_form->>'hospital_accepts_transfer')::boolean,(p_form->>'information_true')::boolean,
    (p_form->>'verification_consent')::boolean) returning * into app;
  insert into medical_aid_documents(application_id,kind,storage_path,file_name,mime_type,size_bytes)
    select app.id,d->>'kind',d->>'storage_path',d->>'file_name',d->>'mime_type',(d->>'size_bytes')::integer
    from jsonb_array_elements(p_documents) d;
  return jsonb_build_object('reference',app.reference,'status',app.status,'created_at',app.created_at);
end $$;
revoke all on function public.create_medical_aid_application(jsonb,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.create_medical_aid_application(jsonb,jsonb,uuid) to service_role;

-- All administrative actions acquire the case lock before touching documents.
create function public.admin_review_medical_aid(p_id uuid,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  app medical_aid_applications%rowtype;
  doc uuid := (p_data->>'document_id')::uuid;
  amount bigint := (p_data->>'amount_paise')::bigint;
  secret uuid;
  result text;
begin
  if not auth_is_admin() then raise exception '[FORBIDDEN] Admin required.'; end if;
  select * into strict app from medical_aid_applications where id=p_id for update;
  case
    when p_action='verify' and app.status='new' then
      update medical_aid_applications set status='under_verification',
        urgency=coalesce(p_data->>'urgency','normal') where id=p_id;
    when p_action in ('verify_file','reject_file') and app.status='under_verification' then
      if p_action='reject_file' then secret:=gen_random_uuid(); end if;
      update medical_aid_documents set
        status=case when secret is null then 'verified' else 'rejected' end,
        replacement_hash=sha256(convert_to(secret::text,'UTF8')),
        expires_at=case when secret is not null then now()+interval '1 hour' end
      where application_id=p_id and id=doc and (status='pending' or (status='rejected' and secret is not null));
      if not found then raise exception '[INVALID_STATE_TRANSITION] File cannot be reviewed.'; end if;
      update medical_aid_applications set checklist='{}' where id=p_id;
    when p_action='checklist' and app.status='under_verification' then
      update medical_aid_applications set checklist=jsonb_build_object(
        'hospital',p_data->'hospital','income',p_data->'income','identity',p_data->'identity') where id=p_id;
    when p_action='committee_review' and app.status='under_verification'
      and app.checklist @> '{"hospital":true,"income":true,"identity":true}'
      and not exists(select from medical_aid_documents where application_id=p_id and status in ('pending','rejected'))
    then update medical_aid_applications set status=p_action where id=p_id;
    when p_action in ('approved','partially_approved','rejected') and app.status='committee_review' then
      if (p_action='approved' and amount is distinct from app.amount_requested_paise)
        or (p_action='partially_approved' and (amount is null or amount>=app.amount_requested_paise))
        or (p_action='rejected' and amount is not null)
      then raise exception '[VALIDATION_ERROR] Invalid decision amount.'; end if;
      update medical_aid_applications set status=p_action,decision=p_action,
        decision_notes=p_data->>'notes', approved_amount_paise=amount where id=p_id;
    when p_action='record_hospital_payment' and app.status in ('approved','partially_approved')
      and amount=app.approved_amount_paise and length(trim(p_data->>'bank_reference')) between 1 and 120
      and (p_data->>'paid_on')::date between (app.created_at at time zone 'Asia/Kolkata')::date
        and (now() at time zone 'Asia/Kolkata')::date then
      update medical_aid_applications set status='paid',paid_amount_paise=amount,
        bank_reference=upper(trim(p_data->>'bank_reference')),paid_on=(p_data->>'paid_on')::date where id=p_id;
    when p_action='close' and app.status='paid' then
      update medical_aid_applications set status='closed' where id=p_id;
    else raise exception '[INVALID_STATE_TRANSITION] Action unavailable.';
  end case;
  select status into result from medical_aid_applications where id=p_id;
  insert into audit_logs(actor_id,actor_role,action,entity_type,entity_id,before_state,after_state)
    values(auth.uid(),'admin','aid.'||p_action,'medical_aid_application',p_id,
      jsonb_build_object('status',app.status),jsonb_build_object('status',result,'document_id',doc,'amount_paise',amount));
  return jsonb_strip_nulls(jsonb_build_object('status',result,'replacement_token',secret));
end $$;
revoke all on function public.admin_review_medical_aid(uuid,text,jsonb) from public,anon,service_role;
grant execute on function public.admin_review_medical_aid(uuid,text,jsonb) to authenticated;

create function public.replace_medical_aid_document(p_reference text,p_phone text,p_token uuid,p_file jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  aid uuid;
  old_doc medical_aid_documents%rowtype;
begin
  select id into aid from medical_aid_applications where reference=p_reference and phone=p_phone
    and status='under_verification' for update;
  update medical_aid_documents set status='superseded',replacement_hash=null,expires_at=null
    where application_id=aid and status='rejected' and expires_at>now()
    and replacement_hash=sha256(convert_to(p_token::text,'UTF8')) returning * into old_doc;
  if not found then raise exception '[NOT_FOUND] Application not found.'; end if;
  insert into medical_aid_documents(application_id,kind,storage_path,file_name,mime_type,size_bytes,replaces_id)
    values(aid,old_doc.kind,p_file->>'storage_path',p_file->>'file_name',p_file->>'mime_type',
      (p_file->>'size_bytes')::integer,old_doc.id);
  update medical_aid_applications set checklist='{}' where id=aid;
end $$;
revoke all on function public.replace_medical_aid_document(text,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.replace_medical_aid_document(text,text,uuid,jsonb) to service_role;
