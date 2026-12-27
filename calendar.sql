-- Private storage. Only the authenticated RPCs below can read these tables.
create table modo_pilot.calendar (
 id uuid primary key,owner_id uuid references auth.users,household uuid references modo_pilot.households,
 version bigint not null,body jsonb not null,changed_by uuid not null,changed_at timestamptz not null,deleted_at timestamptz,
 check ((owner_id is null)<>(household is null))
);
create index calendar_owner on modo_pilot.calendar(owner_id);
create index calendar_family on modo_pilot.calendar(household);
create table modo_pilot.calendar_versions (
 task_id uuid references modo_pilot.calendar,version bigint,body jsonb not null,changed_by uuid,changed_at timestamptz,deleted_at timestamptz,
 primary key(task_id,version)
);
create table modo_pilot.calendar_ops(uid uuid,op_id uuid,request_hash bytea,version bigint,primary key(uid,op_id));
alter table modo_pilot.calendar enable row level security;
alter table modo_pilot.calendar_versions enable row level security;
alter table modo_pilot.calendar_ops enable row level security;
revoke all on modo_pilot.calendar,modo_pilot.calendar_versions,modo_pilot.calendar_ops from public,anon,authenticated;

create function public.modo_calendar_read(p_task uuid default null,p_known jsonb default '{}')
returns setof jsonb language sql stable security definer set search_path='' as $$
 with visible as (
  select p.* from modo_pilot.calendar p where p.owner_id=auth.uid() or p.household in
    (select m.household from modo_pilot.members m where m.uid=auth.uid())
 )
 select case when p_known->>p.id::text=p.version::text then jsonb_build_object('id',p.id,'version',p.version)
   else to_jsonb(p) end || jsonb_build_object('server_now',statement_timestamp())
 from visible p where p_task is null
 union all
 select to_jsonb(v) from modo_pilot.calendar_versions v join visible p on p.id=v.task_id where v.task_id=p_task;
$$;

create function public.modo_calendar_write(p_op uuid,p_task uuid,p_action text,p_base bigint,p_patch jsonb,p_shared boolean default false)
returns bigint language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();h uuid;t modo_pilot.calendar;prev modo_pilot.calendar_ops;digest bytea;kv record;pic jsonb;
begin
 if u is null or p_op is null or p_task is null or p_base is null or p_shared is null or p_action is null
 or p_action not in ('create','patch','delete','restore') or jsonb_typeof(p_patch) is distinct from 'object'
 or octet_length(p_patch::text)>1048576 then raise exception 'invalid';end if;
 select household into h from modo_pilot.members where uid=u for share;
 if p_shared and h is null then raise exception 'forbidden';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_task::text,10));
 select * into t from modo_pilot.calendar where id=p_task for update;
 if found then
  if not coalesce(t.owner_id=u or t.household=h,false) or p_shared<>(t.household is not null) then raise exception 'forbidden';end if;
 elsif p_action<>'create' then raise exception 'forbidden';end if;
 digest:=sha256(convert_to(jsonb_build_array(p_task,p_action,p_base,p_patch,p_shared)::text,'UTF8'));
 select * into prev from modo_pilot.calendar_ops where uid=u and op_id=p_op;
 if found then
  if prev.request_hash<>digest then raise exception 'invalid';end if;
  return prev.version;
 end if;
 if p_action='create' then
  if p_base<>0 or t.id is not null then raise exception 'conflict';end if;
  t.id:=p_task;t.owner_id:=case when not p_shared then u end;t.household:=case when p_shared then h end;
  t.version:=0;t.body:=p_patch;
 else
  if p_base<>t.version or (t.deleted_at is not null)<>(p_action='restore') then raise exception 'conflict';end if;
  if p_action='patch' then
   if p_patch ?| array['createdAt','kind'] then raise exception 'invalid';end if;
   t.body:=t.body||p_patch;
  elsif p_patch<>'{}' then raise exception 'invalid';
  elsif p_action='delete' then t.deleted_at:=clock_timestamp();else t.deleted_at:=null;end if;
 end if;
 if not(t.body ?& array['kind','title','notes','category','createdAt','timing'])
 or t.body->>'kind' not in ('event','reminder')
 or jsonb_typeof(t.body->'createdAt')<>'number' or length(t.body::text)>1048576
 then raise exception 'invalid';end if;
 for kv in select * from jsonb_each(t.body) loop
  if kv.key='createdAt' then continue;end if;
  if kv.key in ('title','kind','category','notes') then
   if jsonb_typeof(kv.value)<>'string' then raise exception 'invalid';end if;
   continue;
  end if;
  if kv.key<>'timing' then
   if kv.key!~'^x_[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'invalid';end if;
   perform substring(kv.key,3)::date;
   if kv.value in ('null'::jsonb,'{"skip":true}'::jsonb) then continue;end if;
  end if;
  pic:=kv.value;
  if jsonb_typeof(pic)<>'object' or not(pic ?& array['date','mode','from','to','rule','until','days','step'])
   or pic-array['date','mode','from','to','rule','until','days','step','category','notes','title']<>'{}'
   or exists(select from jsonb_each(pic) e where jsonb_typeof(e.value)<>'string')
   or pic->>'mode' not in ('date','all','time') or pic->>'rule' not in ('none','daily','weekdays','weekly','monthly','yearly','custom')
   or (pic->>'date')!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
   or (pic->>'step')!~'^[1-9][0-9]{0,3}$'
   or (pic->>'days')!~'^[1-7]{0,7}$' or (pic->>'rule'='weekdays' and pic->>'days'='')
   or (kv.key<>'timing' and (not(pic ?& array['title','category','notes']) or pic->>'rule'<>'none'))
   or (kv.key='timing' and pic ?| array['title','category','notes'])
   then raise exception 'invalid';end if;
  perform (pic->>'date')::date;
  if pic->>'until'<>'' and ((pic->>'until')!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (pic->>'until')::date<(pic->>'date')::date) then raise exception 'invalid';end if;
  if pic->>'mode'='time' and ((pic->>'from')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' or (pic->>'to')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' or pic->>'from'>=pic->>'to') then raise exception 'invalid';end if;
  if kv.key='timing' then pic:=t.body;end if;
  if length(btrim(pic->>'title')) not between 1 and 150 or length(pic->>'category')>80 or length(pic->>'notes')>4000 then raise exception 'invalid';end if;
 end loop;
 t.version:=t.version+1;t.changed_by:=u;t.changed_at:=clock_timestamp();
 if p_action='create' then insert into modo_pilot.calendar select t.*;
 else update modo_pilot.calendar set body=t.body,version=t.version,changed_by=u,changed_at=t.changed_at,deleted_at=t.deleted_at where id=p_task;end if;
 insert into modo_pilot.calendar_versions values(p_task,t.version,t.body,u,t.changed_at,t.deleted_at);
 insert into modo_pilot.calendar_ops values(u,p_op,digest,t.version);
 return t.version;
exception when datetime_field_overflow or invalid_datetime_format then raise exception 'invalid';
end $$;
revoke all on function public.modo_calendar_read(uuid,jsonb),public.modo_calendar_write(uuid,uuid,text,bigint,jsonb,boolean) from public,anon;
grant execute on function public.modo_calendar_read(uuid,jsonb),public.modo_calendar_write(uuid,uuid,text,bigint,jsonb,boolean) to authenticated;

-- Run with two household members and roll back all fixtures before committing.
do $test$
declare a uuid;b uuid;x uuid:=gen_random_uuid();y uuid:=gen_random_uuid();op uuid:=gen_random_uuid();
 j jsonb:='{"kind":"event","title":"Test","notes":"","createdAt":12,"category":"","timing":{"date":"2026-12-17","mode":"time","from":"13:30","to":"14:00","rule":"daily","days":"","step":"1","until":""}}';
begin
 select m.uid,k.uid into strict a,b from modo_pilot.members m join modo_pilot.members k on m.household=k.household and m.uid<>k.uid limit 1;
 perform set_config('request.jwt.claim.sub',a::text,true);
 set local role authenticated;
 perform public.modo_calendar_write(gen_random_uuid(),x,'create',0,j,false);
 perform public.modo_calendar_write(op,y,'create',0,j,true);
 perform public.modo_calendar_write(op,y,'create',0,j,true);
 perform set_config('request.jwt.claim.sub',b::text,true);
 if exists(select from public.modo_calendar_read() r where r->>'id'=x::text) or exists(select from public.modo_calendar_read(x)) then raise exception 'private read';end if;
 begin
  perform public.modo_calendar_write(gen_random_uuid(),x,'delete',1,'{}',false);
  raise exception 'private write';
 exception when others then if sqlerrm<>'forbidden' then raise;end if;end;
 perform public.modo_calendar_write(gen_random_uuid(),y,'patch',1,'{"x_2026-12-18":{"skip":true}}',true);
 if not exists(select from public.modo_calendar_read(null,jsonb_build_object(y,2)) r where r->>'id'=y::text and not(r?'body')) then raise exception 'cache';end if;
 begin
  perform public.modo_calendar_write(gen_random_uuid(),y,'patch',1,'{"title":"old"}',true);
  raise exception 'lost update';
 exception when others then if sqlerrm<>'conflict' then raise;end if;end;
 perform public.modo_calendar_write(gen_random_uuid(),y,'delete',2,'{}',true);
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform public.modo_calendar_write(gen_random_uuid(),y,'restore',3,'{}',true);
 if (select count(*) from public.modo_calendar_read(y))<>4 or not exists(select from public.modo_calendar_read() r where r->>'id'=y::text and r#>>'{body,x_2026-12-18,skip}'='true' and r->>'deleted_at' is null) then raise exception 'restore';end if;
 begin
  perform public.modo_calendar_write(gen_random_uuid(),y,'patch',4,'{"timing":{"date":"bad"}}',true);
  raise exception 'invalid timing';
 exception when others then if sqlerrm<>'invalid' then raise;end if;end;
 raise exception sqlstate 'Z9999' using message='rollback fixtures';
exception when sqlstate 'Z9999' then null;
end $test$;
