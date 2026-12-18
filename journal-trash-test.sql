-- Run only in a test database with two test members.
begin;
do $$
declare u uuid; h uuid; a uuid; b uuid; c uuid;
begin
 select uid,household into strict u,h from modo_pilot.members limit 1;
 perform set_config('request.jwt.claim.sub',u::text,true);
 a:=gen_random_uuid(); b:=gen_random_uuid(); c:=gen_random_uuid();
 insert into modo_pilot.plants (id,owner_id,household,body,version,changed_by,changed_at,deleted_at) values
 (a,u,null,'{}',1,u,now(),statement_timestamp()-interval '168 hours'),
 (b,null,h,'{}',1,u,now(),statement_timestamp()-interval '167 hours'),
 (c,u,null,'{}',1,u,now(),null);
 insert into modo_pilot.plant_versions values(a,1,'{}',u,now(),now());
 if (select count(*) from public.modo_plants_read() r where (r->>'id')::uuid in (a,b,c))<>2 or exists(select from public.modo_plants_read(a)) then raise exception 'visibility plants';end if;
 begin
 update modo_pilot.plants set deleted_at=null where id=a;
 raise exception 'expired restore';
 exception when raise_exception then if sqlerrm<>'forbidden' then raise; end if; end;
 perform modo_pilot.purge_journals();
 if exists(select from modo_pilot.plants where id=a) or exists(select from modo_pilot.plant_versions where task_id=a)
 or (select count(*) from modo_pilot.plants where id in (b,c))<>2 then raise exception 'purge';end if;
 update modo_pilot.plants set deleted_at=null where id=b;
 begin
 insert into modo_pilot.plants (id,owner_id,body,version,changed_by,changed_at) values(a,u,'{}',1,u,now());
 raise exception 'replay';
 exception when raise_exception then if sqlerrm<>'forbidden' then raise; end if;end;
 a:=gen_random_uuid(); b:=gen_random_uuid(); c:=gen_random_uuid();
 insert into modo_pilot.growth (id,owner_id,household,body,version,changed_by,changed_at,deleted_at) values
 (a,u,null,'{}',1,u,now(),statement_timestamp()-interval '168 hours'),
 (b,null,h,'{}',1,u,now(),statement_timestamp()-interval '167 hours'),
 (c,u,null,'{}',1,u,now(),null);
 insert into modo_pilot.growth_versions values(a,1,'{}',u,now(),now());
 if (select count(*) from public.modo_growth_read() r where (r->>'id')::uuid in (a,b,c))<>2 or exists(select from public.modo_growth_read(a)) then raise exception 'visibility growth';end if;
 begin
 update modo_pilot.growth set deleted_at=null where id=a;
 raise exception 'expired restore';
 exception when raise_exception then if sqlerrm<>'forbidden' then raise; end if; end;
 perform modo_pilot.purge_journals();
 if exists(select from modo_pilot.growth where id=a) or exists(select from modo_pilot.growth_versions where task_id=a)
 or (select count(*) from modo_pilot.growth where id in (b,c))<>2 then raise exception 'purge';end if;
 update modo_pilot.growth set deleted_at=null where id=b;
 begin
 insert into modo_pilot.growth (id,owner_id,body,version,changed_by,changed_at) values(a,u,'{}',1,u,now());
 raise exception 'replay';
 exception when raise_exception then if sqlerrm<>'forbidden' then raise; end if;end;
 a:=gen_random_uuid(); b:=gen_random_uuid(); c:=gen_random_uuid();
 insert into modo_pilot.library (id,owner_id,household,body,version,changed_by,changed_at,deleted_at) values
 (a,u,null,'{}',1,u,now(),statement_timestamp()-interval '168 hours'),
 (b,null,h,'{}',1,u,now(),statement_timestamp()-interval '167 hours'),
 (c,u,null,'{}',1,u,now(),null);
 insert into modo_pilot.library_versions values(a,1,'{}',u,now(),now());
 if (select count(*) from public.modo_library_read() r where (r->>'id')::uuid in (a,b,c))<>2 or exists(select from public.modo_library_read(a)) then raise exception 'visibility library';end if;
 begin
 update modo_pilot.library set deleted_at=null where id=a;
 raise exception 'expired restore';
 exception when raise_exception then if sqlerrm<>'forbidden' then raise; end if; end;
 perform modo_pilot.purge_journals();
 if exists(select from modo_pilot.library where id=a) or exists(select from modo_pilot.library_versions where task_id=a)
 or (select count(*) from modo_pilot.library where id in (b,c))<>2 then raise exception 'purge';end if;
 update modo_pilot.library set deleted_at=null where id=b;
 begin
 insert into modo_pilot.library (id,owner_id,body,version,changed_by,changed_at) values(a,u,'{}',1,u,now());
 raise exception 'replay';
 exception when raise_exception then if sqlerrm<>'forbidden' then raise; end if;end;
 a:=gen_random_uuid(); b:=gen_random_uuid(); c:=gen_random_uuid();
 insert into modo_pilot.calendar (id,owner_id,household,body,version,changed_by,changed_at,deleted_at) values
 (a,u,null,'{}',1,u,now(),statement_timestamp()-interval '168 hours'),
 (b,null,h,'{}',1,u,now(),statement_timestamp()-interval '167 hours'),
 (c,u,null,'{}',1,u,now(),null);
 insert into modo_pilot.calendar_versions values(a,1,'{}',u,now(),now());
 if (select count(*) from public.modo_calendar_read() r where (r->>'id')::uuid in (a,b,c))<>2 or exists(select from public.modo_calendar_read(a)) then raise exception 'visibility calendar';end if;
 begin
 update modo_pilot.calendar set deleted_at=null where id=a;
 raise exception 'expired restore';
 exception when raise_exception then if sqlerrm<>'forbidden' then raise; end if; end;
 perform modo_pilot.purge_journals();
 if exists(select from modo_pilot.calendar where id=a) or exists(select from modo_pilot.calendar_versions where task_id=a)
 or (select count(*) from modo_pilot.calendar where id in (b,c))<>2 then raise exception 'purge';end if;
 update modo_pilot.calendar set deleted_at=null where id=b;
 begin
 insert into modo_pilot.calendar (id,owner_id,body,version,changed_by,changed_at) values(a,u,'{}',1,u,now());
 raise exception 'replay';
 exception when raise_exception then if sqlerrm<>'forbidden' then raise; end if;end;
end $$;
rollback;
