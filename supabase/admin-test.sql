begin;
do $$
declare u uuid:=gen_random_uuid(); o uuid; r jsonb;
begin
 select uid into strict o from modo_pilot.solo_owner;
 perform set_config('request.jwt.claim.sub',o::text,true);
 if not (public.modo_solo_profile()->>'admin')::boolean then raise exception 'owner';end if;
 perform public.modo_admin('export');
 insert into auth.users(id,email,raw_app_meta_data) values (u,u||'@example.invalid','{"modo_managed":"yes"}');
 perform public.modo_register_managed(u,'test_qa_983','read');
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform set_config('request.path','/rpc/modo_pilot_read',true);
 perform public.modo_gate();
 if public.modo_solo_profile()->>'mode' is distinct from 'read' then raise exception 'role'; end if;
 begin perform public.modo_admin();raise exception 'admin bypass';exception when insufficient_privilege then null;end;
 perform set_config('request.path','/rpc/modo_finance_write',true);
 begin perform public.modo_gate();raise exception 'edit bypass';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',o::text,true);
 perform public.modo_admin('rename',u,'test_qa_984');
 perform public.modo_admin('mode',u,null,'edit');
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform public.modo_gate();
 perform set_config('request.jwt.claim.sub',o::text,true);
 perform public.modo_admin('mode',u,null,'blocked');
 perform set_config('request.jwt.claim.sub',u::text,true);
 begin perform public.modo_gate();raise exception 'block bypass';exception when insufficient_privilege then null;end;
 if public.modo_solo_address('test_qa_984') is not null then raise exception 'blocked login'; end if;
end $$;
rollback;