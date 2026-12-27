create or replace function public.modo_pilot_empty_trash(p_items jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); h uuid; x jsonb; item uuid; n int:=0;
begin
 if u is null or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 500 then raise exception 'invalid'; end if;
 select household into h from modo_pilot.members where uid=u for share;
 for x in select value from jsonb_array_elements(p_items) order by value->>'kind',value->>'id' loop
  item:=(x->>'id')::uuid;
  case x->>'kind'
  when 'tasks' then
   perform 1 from modo_pilot.tasks where id=item and deleted_at=(x->>'deleted')::timestamptz and version=(x->>'version')::bigint
    and ((household is null and owner_id=u and x->>'scope'='private') or (household=h and x->>'scope'='shared')) for update;
   if not found then raise exception 'stale'; end if;
   insert into modo_pilot.retired_ids(id) values(item) on conflict do nothing;
   delete from modo_pilot.revisions where task_id=item;
   delete from modo_pilot.operations where task_id=item;
   delete from modo_pilot.tasks where id=item;
  when 'habits' then
   perform 1 from modo_pilot.habits where id=item and deleted_at=(x->>'deleted')::timestamptz and version=(x->>'version')::bigint
    and ((household is null and owner_id=u and x->>'scope'='private') or (household=h and x->>'scope'='shared')) for update;
   if not found then raise exception 'stale'; end if;
   insert into modo_pilot.habit_retired(id) values(item) on conflict do nothing;
   delete from modo_pilot.habit_versions where task_id=item;
   delete from modo_pilot.habit_ops where task_id=item;
   delete from modo_pilot.habits where id=item;
  when 'finance' then
   perform 1 from modo_pilot.finance where id=item and deleted_at=(x->>'deleted')::timestamptz and version=(x->>'version')::bigint
    and ((household is null and owner_id=u and x->>'scope'='private') or (household=h and x->>'scope'='shared')) for update;
   if not found then raise exception 'stale'; end if;
   insert into modo_pilot.finance_retired(id) values(item) on conflict do nothing;
   delete from modo_pilot.finance_versions where task_id=item;
   delete from modo_pilot.finance_ops where task_id=item;
   delete from modo_pilot.finance where id=item;
  when 'plants' then
   perform 1 from modo_pilot.plants where id=item and deleted_at=(x->>'deleted')::timestamptz and version=(x->>'version')::bigint
    and ((household is null and owner_id=u and x->>'scope'='private') or (household=h and x->>'scope'='shared')) for update;
   if not found then raise exception 'stale'; end if;
   insert into modo_pilot.journal_retired values('plants',item) on conflict do nothing;
   delete from modo_pilot.plant_versions where task_id=item;
   
   delete from modo_pilot.plants where id=item;
  when 'growth' then
   perform 1 from modo_pilot.growth where id=item and deleted_at=(x->>'deleted')::timestamptz and version=(x->>'version')::bigint
    and ((household is null and owner_id=u and x->>'scope'='private') or (household=h and x->>'scope'='shared')) for update;
   if not found then raise exception 'stale'; end if;
   insert into modo_pilot.journal_retired values('growth',item) on conflict do nothing;
   delete from modo_pilot.growth_versions where task_id=item;
   
   delete from modo_pilot.growth where id=item;
  when 'library' then
   perform 1 from modo_pilot.library where id=item and deleted_at=(x->>'deleted')::timestamptz and version=(x->>'version')::bigint
    and ((household is null and owner_id=u and x->>'scope'='private') or (household=h and x->>'scope'='shared')) for update;
   if not found then raise exception 'stale'; end if;
   insert into modo_pilot.journal_retired values('library',item) on conflict do nothing;
   delete from modo_pilot.library_versions where task_id=item;
   
   delete from modo_pilot.library where id=item;
  when 'calendar' then
   perform 1 from modo_pilot.calendar where id=item and deleted_at=(x->>'deleted')::timestamptz and version=(x->>'version')::bigint
    and ((household is null and owner_id=u and x->>'scope'='private') or (household=h and x->>'scope'='shared')) for update;
   if not found then raise exception 'stale'; end if;
   insert into modo_pilot.journal_retired values('calendar',item) on conflict do nothing;
   delete from modo_pilot.calendar_versions where task_id=item;
   
   delete from modo_pilot.calendar where id=item;
  else raise exception 'invalid'; end case;
  n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function public.modo_pilot_empty_trash(jsonb) from public,anon;
grant execute on function public.modo_pilot_empty_trash(jsonb) to authenticated;