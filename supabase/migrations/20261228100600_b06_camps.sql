-- B06. Wall-clock dates and times in Asia/Kolkata.
create table public.camps (
  id uuid primary key default gen_random_uuid(),
  kind text not null check(kind in ('camp','event')),
  name text not null check(length(trim(name)) between 3 and 120),
  date date not null check(isfinite(date)),
  start_time time not null,
  end_time time not null check(end_time > start_time and end_time < time '24:00'),
  venue text not null check(length(trim(venue)) between 3 and 160),
  city text not null check(length(trim(city)) between 2 and 60),
  partner text not null check(length(trim(partner)) between 2 and 120),
  slots_total integer not null check(slots_total between 1 and 5000),
  description text check(length(description)<=500),
  featured boolean not null default false,
  published boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(not featured or published)
);
create unique index camps_one_featured on public.camps(featured) where featured;
create index camps_calendar on public.camps(date,start_time) where published;
alter table public.camps enable row level security;
revoke all on public.camps from public,anon,authenticated;
-- Do not expose the admin's profile ID to visitors.
grant select(id,kind,name,date,start_time,end_time,venue,city,partner,slots_total,description,featured,published,created_at,updated_at)
  on public.camps to anon,authenticated;
create policy camps_visible on public.camps for select to anon,authenticated using (published);
create policy camps_admin on public.camps for select to authenticated using ((select public.auth_is_admin()));
create trigger camps_time before update on public.camps for each row execute function public.set_updated_at();
create trigger camps_audit after insert or update or delete on public.camps for each row execute function public.audit_community_change();

-- Small admin workload. Serialize feature switches to prevent lost updates.
create function public.write_camp(p_action text,p_id uuid,p_data jsonb)
returns public.camps language plpgsql security definer set search_path='' as $$
declare result public.camps;
begin
  if not public.auth_is_admin() then raise exception '[FORBIDDEN] Admin required'; end if;
  perform pg_advisory_xact_lock(hashtextextended('public.camps',0));
  if p_action='feature' or (p_action in ('create','update') and (p_data->>'featured')::boolean) then
    update public.camps set featured=false where featured and id is distinct from p_id;
  end if;
  case p_action
  when 'create' then
    insert into public.camps(kind,name,date,start_time,end_time,venue,city,partner,slots_total,description,featured,published,created_by)
    values(p_data->>'kind',trim(p_data->>'name'),(p_data->>'date')::date,(p_data->>'start_time')::time,
      (p_data->>'end_time')::time,trim(p_data->>'venue'),trim(p_data->>'city'),trim(p_data->>'partner'),
      (p_data->>'slots_total')::integer,p_data->>'description',coalesce((p_data->>'featured')::boolean,false),
      coalesce((p_data->>'published')::boolean,false),auth.uid()) returning * into result;
  when 'update' then
    update public.camps set kind=p_data->>'kind',name=trim(p_data->>'name'),date=(p_data->>'date')::date,
      start_time=(p_data->>'start_time')::time,end_time=(p_data->>'end_time')::time,venue=trim(p_data->>'venue'),
      city=trim(p_data->>'city'),partner=trim(p_data->>'partner'),slots_total=(p_data->>'slots_total')::integer,
      description=p_data->>'description',featured=(p_data->>'featured')::boolean,published=(p_data->>'published')::boolean
    where id=p_id returning * into result;
  when 'feature' then
    update public.camps set featured=true where id=p_id and published returning * into result;
  when 'publish' then
    update public.camps set published=(p_data->>'published')::boolean,
      featured=featured and (p_data->>'published')::boolean where id=p_id returning * into result;
  when 'delete' then
    delete from public.camps where id=p_id returning * into result;
  end case;
  if result.id is null then raise exception '[NOT_FOUND] Eligible camp missing'; end if;
  return result;
end $$;
revoke all on function public.write_camp(text,uuid,jsonb) from public,anon,authenticated;

create function public.admin_create_camp(p_data jsonb)
returns public.camps language sql security definer set search_path='' as $$
  select public.write_camp('create',null,p_data)
$$;
revoke all on function public.admin_create_camp(jsonb) from public,anon;
grant execute on function public.admin_create_camp(jsonb) to authenticated;

create function public.admin_update_camp(p_id uuid,p_data jsonb)
returns public.camps language sql security definer set search_path='' as $$
  select public.write_camp('update',p_id,p_data)
$$;
revoke all on function public.admin_update_camp(uuid,jsonb) from public,anon;
grant execute on function public.admin_update_camp(uuid,jsonb) to authenticated;

create function public.admin_set_camp_publication(p_id uuid,p_published boolean)
returns public.camps language sql security definer set search_path='' as $$
  select public.write_camp('publish',p_id,jsonb_build_object('published',p_published))
$$;
revoke all on function public.admin_set_camp_publication(uuid,boolean) from public,anon;
grant execute on function public.admin_set_camp_publication(uuid,boolean) to authenticated;

create function public.admin_set_featured_camp(p_id uuid)
returns public.camps language sql security definer set search_path='' as $$
  select public.write_camp('feature',p_id,null)
$$;
revoke all on function public.admin_set_featured_camp(uuid) from public,anon;
grant execute on function public.admin_set_featured_camp(uuid) to authenticated;

create function public.admin_delete_camp(p_id uuid)
returns public.camps language sql security definer set search_path='' as $$
  select public.write_camp('delete',p_id,null)
$$;
revoke all on function public.admin_delete_camp(uuid) from public,anon;
grant execute on function public.admin_delete_camp(uuid) to authenticated;
