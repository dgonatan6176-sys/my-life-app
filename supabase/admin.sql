create table modo_pilot.managed_accounts(
 uid uuid primary key references auth.users(id) on delete cascade,
 login text unique not null check(login ~ '^[a-zA-Z0-9а-яА-ЯёЁ_-]{3,32}$'),
 access_mode text not null default 'edit' check(access_mode in ('edit','read','blocked')),
 created_at timestamptz default now());
alter table modo_pilot.managed_accounts enable row level security;
revoke all on modo_pilot.managed_accounts from public,anon,authenticated;

create function public.modo_gate() returns void language plpgsql security definer set search_path='' as $$
declare m text; path text:=current_setting('request.path',true);
begin
 if auth.uid() is null then return; end if;
 select access_mode into m from modo_pilot.managed_accounts where uid=auth.uid();
 if m is null then return; end if;
 if m='blocked' or path is null or path !~ '^/rpc/modo_((pilot|categories|finance|habits|plans|plants|library|calendar|growth)_read|pilot_seat|solo_profile)$' and
 (m<>'edit' or path !~ '^/rpc/modo_((pilot|categories|finance|habits|plans|plants|library|calendar|growth)_write|pilot_empty_trash|series_manage)$')
 then raise insufficient_privilege; end if;
end $$;
do $$ begin
 if exists(select from pg_db_role_setting where setconfig::text like '%pgrst.db_pre_request%') then raise exception 'existing hook'; end if;
end $$;
alter role authenticator set pgrst.db_pre_request='public.modo_gate';
notify pgrst,'reload config';

alter function public.modo_solo_profile(text) rename to modo_original_profile;
revoke all on function public.modo_original_profile(text) from public,anon,authenticated;
create function public.modo_solo_profile(p_login text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare a modo_pilot.managed_accounts;
begin
 select * into a from modo_pilot.managed_accounts where uid=auth.uid();
 if found then
 if a.access_mode='blocked' or (p_login is not null and a.login<>p_login) then raise insufficient_privilege;end if;
 return jsonb_build_object('login',a.login,'mode',a.access_mode);
 end if;
 return public.modo_original_profile(p_login)||jsonb_build_object('admin',true);
end $$;
revoke all on function public.modo_solo_profile(text) from public,anon;
grant execute on function public.modo_solo_profile(text) to authenticated;

create or replace function public.modo_solo_address(p_login text) returns text language sql stable security definer set search_path='' as $$
 select email::text from auth.users where id in (
 select uid from modo_pilot.solo_owner where login=p_login or login is null
 union all select uid from modo_pilot.managed_accounts where login=p_login and access_mode<>'blocked')
$$;
revoke all on function public.modo_solo_address(text) from public,anon,authenticated;
grant execute on function public.modo_solo_address(text) to service_role;

create function public.modo_admin(p_action text default 'list',p_uid uuid default null,p_login text default null,p_mode text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); t text; rows_json jsonb; result jsonb:='{}';
begin
 if not exists(select from modo_pilot.solo_owner where uid=u and activated and login is not null) then raise insufficient_privilege; end if;
 if p_action='export' then
 foreach t in array array['tasks','finance','habits','plans','categories','plants','library','calendar','growth','series'] loop
 execute format('select coalesce(jsonb_agg(to_jsonb(x)),''[]'') from modo_pilot.%I x where owner_id=$1',t) into rows_json using u;
 result:=result||jsonb_build_object(t,rows_json);
 end loop;
 return jsonb_build_object('version',1,'created',now(),'records',result);
 elsif p_action='rename' then
 if exists(select from modo_pilot.solo_owner where login=p_login) then raise exception 'taken'; end if;
 update modo_pilot.managed_accounts set login=p_login where uid=p_uid;
 if not found then raise insufficient_privilege;end if;
 elsif p_action='mode' then
 update modo_pilot.managed_accounts set access_mode=p_mode where uid=p_uid;
 if not found then raise insufficient_privilege;end if;
 elsif p_action is distinct from 'list' then raise insufficient_privilege;
 end if;
 return jsonb_build_object('time',now(),'accounts',(select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at),'[]') from modo_pilot.managed_accounts a));
end $$;
revoke all on function public.modo_admin(text,uuid,text,text) from public,anon;
grant execute on function public.modo_admin(text,uuid,text,text) to authenticated;

create function public.modo_register_managed(p_uid uuid,p_login text,p_mode text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from auth.users where id=p_uid and raw_app_meta_data->>'modo_managed'='yes')
 or exists(select from modo_pilot.solo_owner where uid=p_uid or login=p_login or login is null)
 then raise insufficient_privilege; end if;
 insert into modo_pilot.managed_accounts(uid,login,access_mode) values(p_uid,p_login,p_mode);
end $$;
revoke all on function public.modo_register_managed(uuid,text,text) from public,anon,authenticated;
grant execute on function public.modo_register_managed(uuid,text,text) to service_role;
notify pgrst,'reload schema';