create table modo_pilot.journal_retired(module text not null,id uuid not null,primary key(module,id));
alter table modo_pilot.journal_retired enable row level security;
revoke all on modo_pilot.journal_retired from public,anon,authenticated;
create function modo_pilot.guard_journal() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if old.deleted_at<=clock_timestamp()-interval '168 hours' then raise exception 'forbidden';end if;
 elsif exists(select from modo_pilot.journal_retired where module=tg_table_name and id=new.id) then
  raise exception 'forbidden';
 end if;
 return new;
end $$;
revoke all on function modo_pilot.guard_journal() from public,anon,authenticated;
create trigger journal_age before update on modo_pilot.plants for each row execute function modo_pilot.guard_journal();
create trigger journal_replay after insert on modo_pilot.plants for each row execute function modo_pilot.guard_journal();
create index plants_trash_date on modo_pilot.plants(deleted_at) where deleted_at is not null;
CREATE OR REPLACE FUNCTION public.modo_plants_read(p_task uuid DEFAULT NULL::uuid, p_known jsonb DEFAULT '{}'::jsonb)
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with visible as (
  select p.* from modo_pilot.plants p where (p.deleted_at is null or p.deleted_at>statement_timestamp()-interval '168 hours') and (p.owner_id=auth.uid() or p.household in
    (select m.household from modo_pilot.members m where m.uid=auth.uid()))
 )
 select case when p_known->>p.id::text=p.version::text then jsonb_build_object('id',p.id,'version',p.version)
   else to_jsonb(p) end || jsonb_build_object('server_now',statement_timestamp())
 from visible p where p_task is null
 union all
 select to_jsonb(v) from modo_pilot.plant_versions v join visible p on p.id=v.task_id where v.task_id=p_task;
$function$
;
create trigger journal_age before update on modo_pilot.growth for each row execute function modo_pilot.guard_journal();
create trigger journal_replay after insert on modo_pilot.growth for each row execute function modo_pilot.guard_journal();
create index growth_trash_date on modo_pilot.growth(deleted_at) where deleted_at is not null;
CREATE OR REPLACE FUNCTION public.modo_growth_read(p_task uuid DEFAULT NULL::uuid, p_known jsonb DEFAULT '{}'::jsonb)
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with visible as (
  select p.* from modo_pilot.growth p where (p.deleted_at is null or p.deleted_at>statement_timestamp()-interval '168 hours') and (p.owner_id=auth.uid() or p.household in
    (select m.household from modo_pilot.members m where m.uid=auth.uid()))
 )
 select case when p_known->>p.id::text=p.version::text then jsonb_build_object('id',p.id,'version',p.version)
   else to_jsonb(p) end || jsonb_build_object('server_now',statement_timestamp())
 from visible p where p_task is null
 union all
 select to_jsonb(v) from modo_pilot.growth_versions v join visible p on p.id=v.task_id where v.task_id=p_task;
$function$
;
create trigger journal_age before update on modo_pilot.library for each row execute function modo_pilot.guard_journal();
create trigger journal_replay after insert on modo_pilot.library for each row execute function modo_pilot.guard_journal();
create index library_trash_date on modo_pilot.library(deleted_at) where deleted_at is not null;
CREATE OR REPLACE FUNCTION public.modo_library_read(p_task uuid DEFAULT NULL::uuid, p_known jsonb DEFAULT '{}'::jsonb)
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with visible as (
  select p.* from modo_pilot.library p where (p.deleted_at is null or p.deleted_at>statement_timestamp()-interval '168 hours') and (p.owner_id=auth.uid() or p.household in
    (select m.household from modo_pilot.members m where m.uid=auth.uid()))
 )
 select case when p_known->>p.id::text=p.version::text then jsonb_build_object('id',p.id,'version',p.version)
   else to_jsonb(p) end || jsonb_build_object('server_now',statement_timestamp())
 from visible p where p_task is null
 union all
 select to_jsonb(v) from modo_pilot.library_versions v join visible p on p.id=v.task_id where v.task_id=p_task;
$function$
;
create trigger journal_age before update on modo_pilot.calendar for each row execute function modo_pilot.guard_journal();
create trigger journal_replay after insert on modo_pilot.calendar for each row execute function modo_pilot.guard_journal();
create index calendar_trash_date on modo_pilot.calendar(deleted_at) where deleted_at is not null;
CREATE OR REPLACE FUNCTION public.modo_calendar_read(p_task uuid DEFAULT NULL::uuid, p_known jsonb DEFAULT '{}'::jsonb)
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with visible as (
  select p.* from modo_pilot.calendar p where (p.deleted_at is null or p.deleted_at>statement_timestamp()-interval '168 hours') and (p.owner_id=auth.uid() or p.household in
    (select m.household from modo_pilot.members m where m.uid=auth.uid()))
 )
 select case when p_known->>p.id::text=p.version::text then jsonb_build_object('id',p.id,'version',p.version)
   else to_jsonb(p) end || jsonb_build_object('server_now',statement_timestamp())
 from visible p where p_task is null
 union all
 select to_jsonb(v) from modo_pilot.calendar_versions v join visible p on p.id=v.task_id where v.task_id=p_task;
$function$
;

create function modo_pilot.purge_journals() returns integer language plpgsql set search_path='' as $$
declare item uuid; n integer:=0;
begin
 for item in select id from modo_pilot.plants where deleted_at<=statement_timestamp()-interval '168 hours' order by deleted_at limit 500 for update skip locked loop
  insert into modo_pilot.journal_retired values('plants',item) on conflict do nothing;
  delete from modo_pilot.plant_versions where task_id=item;
  delete from modo_pilot.plants where id=item;
  n:=n+1;
 end loop;
 for item in select id from modo_pilot.growth where deleted_at<=statement_timestamp()-interval '168 hours' order by deleted_at limit 500 for update skip locked loop
  insert into modo_pilot.journal_retired values('growth',item) on conflict do nothing;
  delete from modo_pilot.growth_versions where task_id=item;
  delete from modo_pilot.growth where id=item;
  n:=n+1;
 end loop;
 for item in select id from modo_pilot.library where deleted_at<=statement_timestamp()-interval '168 hours' order by deleted_at limit 500 for update skip locked loop
  insert into modo_pilot.journal_retired values('library',item) on conflict do nothing;
  delete from modo_pilot.library_versions where task_id=item;
  delete from modo_pilot.library where id=item;
  n:=n+1;
 end loop;
 for item in select id from modo_pilot.calendar where deleted_at<=statement_timestamp()-interval '168 hours' order by deleted_at limit 500 for update skip locked loop
  insert into modo_pilot.journal_retired values('calendar',item) on conflict do nothing;
  delete from modo_pilot.calendar_versions where task_id=item;
  delete from modo_pilot.calendar where id=item;
  n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function modo_pilot.purge_journals() from public,anon,authenticated;
select cron.schedule('modo-journals-trash-7d','* * * * *','select modo_pilot.purge_journals()');
