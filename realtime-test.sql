-- Isolated staging test with two members. No data is committed.
begin;
delete from modo_live.signals where module='tasks';
do $$
declare a uuid;b uuid;h uuid;i uuid:=gen_random_uuid();j uuid:=gen_random_uuid(); n int;
begin
 select x.uid,y.uid,x.household into strict a,b,h from modo_pilot.members x join modo_pilot.members y on x.household=y.household and x.uid<>y.uid limit 1;
 perform set_config('request.jwt.claim.sub',a::text,true);
 insert into modo_pilot.tasks(id,owner_id,body,version,changed_by,changed_at) values(i,a,'{"title":"private test"}',1,a,now());
 if (select count(*) from modo_live.signals where module='tasks' and recipient=a and revision=1)<>1 or exists(select from modo_live.signals where module='tasks' and recipient=b) then raise exception 'private routing';end if;
 insert into modo_pilot.tasks(id,household,body,version,changed_by,changed_at) values(j,h,'{}',1,a,now());
 update modo_pilot.tasks set version=2,deleted_at=now() where id=j;
 update modo_pilot.tasks set version=3,deleted_at=null where id=j;
 if not exists(select from modo_live.signals where module='tasks' and recipient=b and revision=3 and module='tasks') then raise exception 'shared routing';end if;
end $$;
set local role authenticated;
do $$
begin
 if (select count(*) from modo_live.signals where module='tasks')<>1 or not exists(select from modo_live.signals where module='tasks' and revision=4 and recipient=auth.uid()) then raise exception 'RLS';end if;
 if has_table_privilege('authenticated','modo_live.signals','insert') or has_table_privilege('anon','modo_live.signals','select') then raise exception 'grants';end if;
end $$;
reset role;
rollback;
