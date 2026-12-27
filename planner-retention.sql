-- Requires the MODO pilot schema. Apply only to a project with approved retention.
begin;
create or replace function modo_pilot.purge_expired() returns integer language plpgsql security invoker set search_path='' as $$
declare item uuid; n int:=0;
begin
 for item in select id from modo_pilot.tasks where deleted_at<=statement_timestamp()-interval '168 hours' order by deleted_at limit 500 for update skip locked loop
 insert into modo_pilot.retired_ids(id) values(item) on conflict do nothing;
 delete from modo_pilot.revisions where task_id=item;
 delete from modo_pilot.operations where task_id=item;
 delete from modo_pilot.tasks where id=item;
 n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function modo_pilot.purge_expired() from public,anon,authenticated;
create or replace function public.modo_pilot_read(p_task uuid default null) returns setof jsonb language sql stable security invoker set search_path='' as $$
 select to_jsonb(t)||jsonb_build_object('server_now',statement_timestamp()) from modo_pilot.tasks t where p_task is null
 union all select to_jsonb(r) from modo_pilot.revisions r where r.task_id=p_task;
$$;
create extension if not exists pg_cron;
select cron.schedule('modo-pilot-trash-7d','* * * * *','select modo_pilot.purge_expired()');
commit;
