-- Run in an isolated database with two test members.
begin;
do $$
declare a uuid;b uuid;i uuid:=gen_random_uuid();ref text:='calendar:'||gen_random_uuid()::text;
body jsonb:='{"kind":"note","title":"Link test","notes":"","createdAt":1,"modified":1,"image":[],"url":"","author":"","favorite":false,"category":"","tags":[],"steps":[],"links":[]}';
begin
 select x.uid,y.uid into strict a,b from modo_pilot.members x join modo_pilot.members y using(household) where x.seat=1 and y.seat=2;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform public.modo_library_write(gen_random_uuid(),i,'create',0,body||jsonb_build_object('links',jsonb_build_array(ref)),false);
 if not exists(select from public.modo_library_read() r where r->>'id'=i::text and r->'body'->'links'->>0=ref) then raise exception 'missing'; end if;
 begin
 perform public.modo_library_write(gen_random_uuid(),i,'patch',1,'{"links":["unknown:00000000-0000-0000-0000-000000000000"]}',false);
 raise exception 'unexpected link';
 exception when raise_exception then if sqlerrm<>'invalid' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',b::text,true);
 if exists(select from public.modo_library_read() r where r->>'id'=i::text) or exists(select from public.modo_library_read(i)) then raise exception 'visibility';end if;
end $$;
rollback;
