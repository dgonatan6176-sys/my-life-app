-- Serialize the two login namespaces on the owner row, including admin edits.
create function modo_pilot.guard_managed_login() returns trigger
language plpgsql security definer set search_path='' as $$
declare owner_login text;
begin
 select login into strict owner_login from modo_pilot.solo_owner for update;
 if owner_login is null or owner_login=new.login then raise unique_violation; end if;
 return new;
end $$;
revoke all on function modo_pilot.guard_managed_login() from public,anon,authenticated;
create trigger managed_login_unique before insert or update of login on modo_pilot.managed_accounts
 for each row execute function modo_pilot.guard_managed_login();

create function public.modo_change_login(p_login text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); owner_uid uuid;
begin
 if p_login is null or p_login !~ '^[a-zA-Z0-9а-яА-ЯёЁ_-]{3,32}$' then raise invalid_parameter_value; end if;
 if not exists (
 select 1 from auth.sessions s join auth.mfa_amr_claims a on a.session_id=s.id
 where s.user_id=u and s.id=(auth.jwt()->>'session_id')::uuid
 and s.created_at>now()-interval '90 seconds' and a.authentication_method='password'
 ) then raise insufficient_privilege; end if;
 select uid into strict owner_uid from modo_pilot.solo_owner where activated for update;
 if u=owner_uid then
 if exists(select from modo_pilot.managed_accounts where login=p_login) then raise unique_violation; end if;
 update modo_pilot.solo_owner set login=p_login where uid=u;
 else
 update modo_pilot.managed_accounts set login=p_login where uid=u and access_mode<>'blocked';
 if not found then raise insufficient_privilege;end if;
 end if;
 return jsonb_build_object('login',p_login);
end $$;
revoke all on function public.modo_change_login(text) from public,anon;
grant execute on function public.modo_change_login(text) to authenticated;

create or replace function public.modo_gate() returns void language plpgsql security definer set search_path='' as $$
declare m text; path text:=current_setting('request.path',true);
begin
 if auth.uid() is null then return; end if;
 select access_mode into m from modo_pilot.managed_accounts where uid=auth.uid();
 if m is null then return; end if;
 if m='blocked' or path is null or path !~ '^/rpc/modo_((pilot|categories|finance|habits|plans|plants|library|calendar|growth)_read|pilot_seat|solo_profile|change_login)$' and
 (m<>'edit' or path !~ '^/rpc/modo_((pilot|categories|finance|habits|plans|plants|library|calendar|growth)_write|pilot_empty_trash|series_manage)$')
 then raise insufficient_privilege; end if;
end $$;
notify pgrst,'reload schema';