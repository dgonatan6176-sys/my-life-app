begin;
do $$
declare u uuid:=gen_random_uuid(); o uuid; s uuid:=gen_random_uuid(); old_login text;
begin
 select uid,login into strict o,old_login from modo_pilot.solo_owner;
 insert into auth.users(id,email,raw_app_meta_data) values(u,u||'@example.invalid','{"modo_managed":"yes"}');
 perform public.modo_register_managed(u,'test_qa_983','read');
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'session_id',s)::text,true);
 perform set_config('request.path','/rpc/modo_change_login',true);
 perform public.modo_gate();
 begin perform public.modo_change_login('qa_new');raise exception 'no session';exception when insufficient_privilege then null;end;
 insert into auth.sessions(id,user_id,created_at) values(s,u,now());
 insert into auth.mfa_amr_claims(id,session_id,created_at,updated_at,authentication_method) values(gen_random_uuid(),s,now(),now(),'password');
 perform public.modo_change_login('qa_new');
 if public.modo_solo_profile()->>'login' is distinct from 'qa_new' then raise exception 'rename'; end if;
 begin perform public.modo_change_login(old_login);raise exception 'owner collision';exception when unique_violation then null;end;
 update modo_pilot.managed_accounts set access_mode='blocked' where uid=u;
 begin perform public.modo_change_login('qa_next');raise exception 'blocked';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',o,'session_id',s)::text,true);
 begin perform public.modo_change_login('qa_other');raise exception 'session mismatch';exception when insufficient_privilege then null;end;
 update auth.sessions set user_id=o where id=s;
 begin perform public.modo_change_login('qa_new');raise exception 'managed collision';exception when unique_violation then null;end;
 perform public.modo_change_login('qa_owner');
 if public.modo_solo_profile()->>'login' is distinct from 'qa_owner' then raise exception 'owner rename'; end if;
 update auth.sessions set created_at=now()-interval '5 minutes' where id=s;
 begin perform public.modo_change_login('qa_expired');raise exception 'expired';exception when insufficient_privilege then null;end;
end $$;
rollback;