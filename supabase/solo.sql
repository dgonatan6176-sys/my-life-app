-- Seed solo_owner once with the verified owner UUID before opening the app.
create table modo_pilot.solo_owner(singleton boolean primary key default true check(singleton),uid uuid not null unique references auth.users(id),login text,activated boolean not null default false);
alter table modo_pilot.solo_owner enable row level security;
revoke all on modo_pilot.solo_owner from public,anon,authenticated;
create function public.modo_solo_profile(p_login text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); s modo_pilot.solo_owner; h uuid; r record; newid uuid;
begin
 select * into s from modo_pilot.solo_owner where uid=u for update;
 if not found then raise exception 'forbidden';end if;
 if p_login is not null then
 if p_login !~ '^[a-zA-Z0-9а-яА-ЯёЁ_-]{3,32}$' then raise exception 'invalid';end if;
 if s.login is not null and s.login<>p_login then raise exception 'already set';end if;
 s.login:=p_login;
 end if;
 if not s.activated then
 select household into h from modo_pilot.members where uid=u;
 for r in select * from modo_pilot.tasks where household=h and deleted_at is null for share loop
 newid:=gen_random_uuid();
 insert into modo_pilot.tasks(id,owner_id,body,version,changed_by,changed_at) values(newid,u,r.body-'assignee',r.version,u,r.changed_at);
 insert into modo_pilot.revisions(task_id,version,body,changed_by,changed_at,deleted_at)
 select newid,version,body-'assignee',u,changed_at,deleted_at from modo_pilot.revisions where task_id=r.id;
 end loop;
for r in select * from modo_pilot.finance where household=h and deleted_at is null for share loop
 newid:=gen_random_uuid();
 insert into modo_pilot.finance(id,owner_id,body,version,changed_by,changed_at) values(newid,u,r.body-'assignee',r.version,u,r.changed_at);
 insert into modo_pilot.finance_versions(task_id,version,body,changed_by,changed_at,deleted_at)
 select newid,version,body-'assignee',u,changed_at,deleted_at from modo_pilot.finance_versions where task_id=r.id;
 end loop;
 end if;
 update modo_pilot.solo_owner set activated=true,login=s.login where uid=u;
 return jsonb_build_object('login',s.login);
end $$;
revoke all on function public.modo_solo_profile(text) from public,anon;
grant execute on function public.modo_solo_profile(text) to authenticated;
create function public.modo_solo_address(p_login text) returns text language sql stable security definer set search_path='' as $$
select a.email from modo_pilot.solo_owner s join auth.users a on a.id=s.uid where s.login=p_login or s.login is null
$$;
revoke all on function public.modo_solo_address(text) from public,anon,authenticated;
grant execute on function public.modo_solo_address(text) to service_role;