begin;
create table modo_pilot.series(id uuid primary key,owner_id uuid references auth.users(id),household uuid references modo_pilot.households(id),version bigint not null default 1,template jsonb not null,anchor date not null,due date not null,ends date,freq text not null,paused boolean not null default false,finished boolean not null default false,check((owner_id is null)<>(household is null)));
alter table modo_pilot.series enable row level security;
revoke all on modo_pilot.series from public,anon,authenticated;
create function public.modo_series_manage(p_action text default 'list',p_id uuid default null,p_version bigint default 0,p_body jsonb default '{}',p_shared boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();h uuid;s modo_pilot.series;today date:=(now() at time zone 'Asia/Yekaterinburg')::date;dt date;stop_at date;next_d date;b jsonb;f text;result jsonb;
begin
if u is null then raise exception 'forbidden';end if;
select household into h from modo_pilot.members where uid=u for share;
if p_action is null or p_action not in ('list','create','edit','confirm','skip','pause','resume') or p_shared is null or p_version is null or jsonb_typeof(p_body) is distinct from 'object' or length(p_body::text)>4096 then raise exception 'invalid';end if;
if p_action<>'list' then
 if p_id is null or (p_shared and h is null) then raise exception 'forbidden';end if;
 if p_action='create' then
  if p_version<>0 then raise exception 'invalid';end if;
  s.id:=p_id;s.owner_id:=case when not p_shared then u end;s.household:=case when p_shared then h end;s.paused:=false;s.finished:=false;s.version:=0;
 else
  select * into s from modo_pilot.series where id=p_id for update;
  if not found or not coalesce(s.owner_id=u or s.household=h,false) or p_shared<>(s.household is not null) then raise exception 'forbidden';end if;
  if s.finished or s.version<>p_version then raise exception 'conflict';end if;
 end if;
 if p_action in ('create','edit','confirm') then
  b:=p_body-array['freq','until'];
  if b-array['type','amount','category','date','notes']<>'{}' or not (b ?& array['type','amount','category','date','notes']) or jsonb_typeof(b->'type')<>'string' or b->>'type' not in ('expense','income') or jsonb_typeof(b->'category')<>'string' or length(btrim(b->>'category')) not between 1 and 60 or b->>'category' in ('__proto__','constructor','prototype') or jsonb_typeof(b->'amount')<>'number' or (b->>'amount')!~'^[1-9][0-9]{0,10}$' or jsonb_typeof(b->'notes')<>'string' or length(b->>'notes')>300 or (b->>'date') is null or (b->>'date')!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'invalid';end if;
  dt:=(b->>'date')::date;
  if left(b->>'category',1)='@' and not exists(select from modo_pilot.categories c where '@'||c.id::text=b->>'category' and c.owner_id is not distinct from s.owner_id and c.household is not distinct from s.household and c.body->>'category'=b->>'type' and c.body->>'notes'='active') then raise exception 'invalid';end if;
 end if;
 if p_action in ('create','edit') then
  f:=p_body->>'freq';if f is null or f not in ('day','week','month','year') or jsonb_typeof(p_body->'until') is distinct from 'string' then raise exception 'invalid';end if;
  stop_at:=nullif(p_body->>'until','')::date;
  if stop_at<dt or dt>date '9999-12-31' then raise exception 'invalid';end if;
  if s.due is distinct from dt or s.freq is distinct from f then s.anchor:=dt;end if;
  s.due:=dt;s.ends:=stop_at;s.freq:=f;s.template:=b-'date';
 elsif p_action in ('pause','resume') then s.paused:=p_action='pause';
 else
  if s.due>today or s.paused then raise exception 'invalid';end if;
  if p_action='confirm' then
   if dt<>s.due then raise exception 'conflict';end if;
   perform public.modo_finance_write(gen_random_uuid(),gen_random_uuid(),'create',0,b||jsonb_build_object('createdAt',floor(extract(epoch from clock_timestamp())*1000)::bigint),p_shared);
  end if;
  if s.freq in ('day','week') then next_d:=s.due+case when s.freq='day' then 1 else 7 end;
  else
   next_d:=(date_trunc('month',s.due)+case when s.freq='month' then interval '1 month' else interval '1 year' end)::date;
   next_d:=least(next_d+extract(day from s.anchor)::integer-1,(next_d+interval '1 month')::date-1);
  end if;
  s.finished:=coalesce(next_d>s.ends,false);s.due:=next_d;
 end if;
 s.version:=s.version+1;
 if p_action='create' then insert into modo_pilot.series select s.* on conflict do nothing;if not found then raise exception 'conflict';end if;
 else update modo_pilot.series set version=s.version,template=s.template,anchor=s.anchor,due=s.due,ends=s.ends,freq=s.freq,paused=s.paused,finished=s.finished where id=s.id;end if;
end if;
select coalesce(jsonb_agg(r.template||jsonb_build_object('id',r.id,'version',r.version,'scope',case when r.household is null then 'private' else 'shared' end,'date',r.due,'until',coalesce(to_char(r.ends,'YYYY-MM-DD'),''),'freq',r.freq,'paused',r.paused) order by r.paused,r.due,r.id),'[]'::jsonb) into result from modo_pilot.series r where not r.finished and (r.owner_id=u or r.household=h);
return jsonb_build_object('today',today,'items',result);
end $$;
revoke all on function public.modo_series_manage(text,uuid,bigint,jsonb,boolean) from public,anon;
grant execute on function public.modo_series_manage(text,uuid,bigint,jsonb,boolean) to authenticated;
savepoint verify_series;
do $$ declare a uuid;b uuid;x uuid:=gen_random_uuid();y uuid:=gen_random_uuid();j jsonb:='{"type":"expense","amount":1234,"category":"Тест","date":"2024-01-31","notes":"","freq":"month","until":"2024-04-30"}';r jsonb;n bigint;begin
select m.uid,k.uid into strict a,b from modo_pilot.members m join modo_pilot.members k on m.household=k.household and m.uid<>k.uid limit 1;
perform set_config('request.jwt.claim.sub',a::text,true);set local role authenticated;
perform public.modo_series_manage('create',x,0,j,false);
perform public.modo_series_manage('create',y,0,j,true);
perform set_config('request.jwt.claim.sub',b::text,true);
if exists(select from jsonb_array_elements(public.modo_series_manage()->'items') v where v->>'id'=x::text) then raise exception 'private';end if;
begin perform public.modo_series_manage('skip',x,1,'{}',false);raise exception 'private write';exception when others then if sqlerrm<>'forbidden' then raise;end if;end;
select count(*) into n from public.modo_finance_read();
r:=public.modo_series_manage('confirm',y,1,j||'{"amount":2345}'::jsonb,true);
if not exists(select from jsonb_array_elements(r->'items') v where v->>'id'=y::text and v->>'date'='2024-02-29' and v->>'amount'='1234') then raise exception 'monthly anchor';end if;
begin perform public.modo_series_manage('confirm',y,1,j,true);raise exception 'duplicate';exception when others then if sqlerrm<>'conflict' then raise;end if;end;
r:=public.modo_series_manage('skip',y,2,'{}',true);
if not exists(select from jsonb_array_elements(r->'items') v where v->>'id'=y::text and v->>'date'='2024-03-31') or (select count(*) from public.modo_finance_read())<>n+1 then raise exception 'skip';end if;
perform public.modo_series_manage('pause',y,3,'{}',true);
begin perform public.modo_series_manage('skip',y,4,'{}',true);raise exception 'paused';exception when others then if sqlerrm<>'invalid' then raise;end if;end;
perform public.modo_series_manage('resume',y,4,'{}',true);
perform public.modo_series_manage('edit',y,5,j||'{"date":"2024-03-31","until":"2024-03-31"}'::jsonb,true);
r:=public.modo_series_manage('skip',y,6,'{}',true);
if exists(select from jsonb_array_elements(r->'items') v where v->>'id'=y::text) then raise exception 'end date';end if;
end $$;
rollback to savepoint verify_series;
commit;
select count(*) as schedules from modo_pilot.series;
