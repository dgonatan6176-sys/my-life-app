-- Only in an isolated test database with two members.
begin;
do $$
declare u uuid;v uuid;i uuid:=gen_random_uuid();b jsonb:='{"title":"Test","notes":"","category":"Дом","due":"2026-12-31","done":false,"doneAt":0,"createdAt":1}';
begin
 select a.uid,c.uid into strict u,v from modo_pilot.members a join modo_pilot.members c using(household) where a.seat=1 and c.seat=2;
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform public.modo_pilot_write(gen_random_uuid(),i,'create',0,b,true);
 perform public.modo_pilot_write(gen_random_uuid(),i,'patch',1,jsonb_build_object('priority','high','assignee','2','time','14:30','repeat','{"date":"2026-12-31","rule":"monthly","until":"","days":"","step":"1"}','checks','+Test','subtasks','-Task'),true);
 perform set_config('request.jwt.claim.sub',v::text,true);
 if public.modo_pilot_seat()<>2 then raise exception 'seat';end if;
 perform public.modo_pilot_write(gen_random_uuid(),i,'patch',2,'{"due":"2027-01-31","checks":"-Test"}',true);
 begin
 perform public.modo_pilot_write(gen_random_uuid(),i,'patch',3,'{"time":"26:00"}',true);
 raise exception 'bad time';
 exception when raise_exception then if sqlerrm<>'invalid' then raise;end if;end;
 begin
 perform public.modo_pilot_write(gen_random_uuid(),gen_random_uuid(),'create',0,b||'{"assignee":"2"}',false);
 raise exception 'private assignment';
 exception when raise_exception then if sqlerrm<>'invalid' then raise;end if;end;
end $$;
rollback;
