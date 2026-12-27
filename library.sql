-- Private storage. Only the authenticated RPCs below can read these tables.
create table modo_pilot.library (
 id uuid primary key,owner_id uuid references auth.users,household uuid references modo_pilot.households,
 version bigint not null,body jsonb not null,changed_by uuid not null,changed_at timestamptz not null,deleted_at timestamptz,
 check ((owner_id is null)<>(household is null))
);
create index library_owner on modo_pilot.library(owner_id);
create index library_family on modo_pilot.library(household);
create table modo_pilot.library_versions (
 task_id uuid references modo_pilot.library,version bigint,body jsonb not null,changed_by uuid,changed_at timestamptz,deleted_at timestamptz,
 primary key(task_id,version)
);
create table modo_pilot.library_ops(uid uuid,op_id uuid,request_hash bytea,version bigint,primary key(uid,op_id));
alter table modo_pilot.library enable row level security;
alter table modo_pilot.library_versions enable row level security;
alter table modo_pilot.library_ops enable row level security;
revoke all on modo_pilot.library,modo_pilot.library_versions,modo_pilot.library_ops from public,anon,authenticated;

create function public.modo_library_read(p_task uuid default null,p_known jsonb default '{}')
returns setof jsonb language sql stable security definer set search_path='' as $$
 with visible as (
  select p.* from modo_pilot.library p where p.owner_id=auth.uid() or p.household in
    (select m.household from modo_pilot.members m where m.uid=auth.uid())
 )
 select case when p_known->>p.id::text=p.version::text then jsonb_build_object('id',p.id,'version',p.version)
   else to_jsonb(p) end || jsonb_build_object('server_now',statement_timestamp())
 from visible p where p_task is null
 union all
 select to_jsonb(v) from modo_pilot.library_versions v join visible p on p.id=v.task_id where v.task_id=p_task;
$$;

create function public.modo_library_write(p_op uuid,p_task uuid,p_action text,p_base bigint,p_patch jsonb,p_shared boolean default false)
returns bigint language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();h uuid;t modo_pilot.library;prev modo_pilot.library_ops;digest bytea;kv record;pic jsonb;
begin
 if u is null or p_op is null or p_task is null or p_base is null or p_shared is null or p_action is null
 or p_action not in ('create','patch','delete','restore') or jsonb_typeof(p_patch) is distinct from 'object'
 or octet_length(p_patch::text)>6500000 then raise exception 'invalid';end if;
 select household into h from modo_pilot.members where uid=u for share;
 if p_shared and h is null then raise exception 'forbidden';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_task::text,9));
 select * into t from modo_pilot.library where id=p_task for update;
 if found then
  if not coalesce(t.owner_id=u or t.household=h,false) or p_shared<>(t.household is not null) then raise exception 'forbidden';end if;
 elsif p_action<>'create' then raise exception 'forbidden';end if;
 digest:=sha256(convert_to(jsonb_build_array(p_task,p_action,p_base,p_patch,p_shared)::text,'UTF8'));
 select * into prev from modo_pilot.library_ops where uid=u and op_id=p_op;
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
 if not(t.body ?& array['kind','title','notes','createdAt','modified','image','url','author','favorite','category','tags','steps','links'])
 or t.body->>'kind' not in ('note','idea','list','volume','link','file','material','guide')
 or length(btrim(t.body->>'title')) not between 1 and 150 or length(t.body->>'notes')>30000
 or length(t.body->>'author')>180 or length(t.body->>'category')>80 or length(t.body->>'url')>2048
 or (t.body->>'url'<>'' and t.body->>'url'!~*'^https?://[^[:space:]]+$')
 or (t.body->>'kind'='link' and t.body->>'url'='')
 or (t.body->>'kind'='file' and t.body->'image'='[]'::jsonb)
 or (t.body->>'kind' in ('list','guide') and t.body->'steps'='[]'::jsonb)
 then raise exception 'invalid';end if;
 for kv in select * from jsonb_each(t.body) loop
  if kv.key in ('title','kind','notes','url','author','category') and jsonb_typeof(kv.value)='string' then continue;end if;
  if kv.key in ('createdAt','modified') and jsonb_typeof(kv.value)='number' and (kv.value::text)~'^[0-9]{1,14}$' then continue;end if;
  if (kv.key='favorite' or kv.key~'^tick_[a-f0-9-]{36}$') and jsonb_typeof(kv.value)='boolean' then continue;end if;
  if kv.key not in ('image','links','steps','tags') or jsonb_typeof(kv.value)<>'array' then raise exception 'invalid';end if;
  if jsonb_array_length(kv.value)>300 then raise exception 'invalid';end if;
  for pic in select value from jsonb_array_elements(kv.value) loop
   if jsonb_typeof(pic)<>'string' then raise exception 'invalid';end if;
   if kv.key='image' then
    if position(':' in (pic#>>'{}')) not between 2 and 2049 or
      translate(split_part(pic#>>'{}',':',2),'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=','')<>'' or
      length(replace(pic::text,':',''))<>length(pic::text)-1 then raise exception 'invalid';end if;
   elsif kv.key='links' then
    if (pic#>>'{}')!~'^(planner|habits|finance|plants|growth):[a-f0-9-]{36}$' then raise exception 'invalid';end if;
   elsif kv.key='steps' then
    if (pic#>>'{}')!~'^[a-f0-9-]{36}:.+' or length(pic::text)>1050 then raise exception 'invalid';end if;
   elsif length(pic::text)>180 then raise exception 'invalid';end if;
  end loop;
 end loop;
 if octet_length((t.body->'image')::text)>5700000 or octet_length(t.body::text)>6500000 then raise exception 'invalid';end if;
 t.version:=t.version+1;t.changed_by:=u;t.changed_at:=clock_timestamp();
 if p_action='create' then insert into modo_pilot.library select t.*;
 else update modo_pilot.library set body=t.body,version=t.version,changed_by=u,changed_at=t.changed_at,deleted_at=t.deleted_at where id=p_task;end if;
 -- Keep the change, not a second copy of attachments on every edit.
 insert into modo_pilot.library_versions values(p_task,t.version,(p_patch-'image')||
 jsonb_build_object('kind',t.body->>'kind','title',t.body->>'title','imageChanged',p_patch?'image','action',p_action),u,t.changed_at,t.deleted_at);
 insert into modo_pilot.library_ops values(u,p_op,digest,t.version);
 return t.version;
exception when datetime_field_overflow or invalid_datetime_format then raise exception 'invalid';
end $$;
revoke all on function public.modo_library_read(uuid,jsonb),public.modo_library_write(uuid,uuid,text,bigint,jsonb,boolean) from public,anon;
grant execute on function public.modo_library_read(uuid,jsonb),public.modo_library_write(uuid,uuid,text,bigint,jsonb,boolean) to authenticated;

-- Run with two household members and roll back all fixtures before committing.
do $test$
declare a uuid;b uuid;x uuid:=gen_random_uuid();y uuid:=gen_random_uuid();op uuid:=gen_random_uuid();
 j jsonb:='{"kind":"file","title":"Test","notes":"private","createdAt":12,"modified":12,"url":"","author":"","category":"","tags":[],"steps":[],"links":[],"favorite":false,"image":["test.txt:QQ==","b.txt:Qg=="]}';
begin
 select m.uid,k.uid into strict a,b from modo_pilot.members m join modo_pilot.members k on m.household=k.household and m.uid<>k.uid limit 1;
 perform set_config('request.jwt.claim.sub',a::text,true);
 set local role authenticated;
 perform public.modo_library_write(gen_random_uuid(),x,'create',0,j,false);
 perform public.modo_library_write(op,y,'create',0,j,true);
 perform public.modo_library_write(op,y,'create',0,j,true);
 perform set_config('request.jwt.claim.sub',b::text,true);
 if exists(select from public.modo_library_read() r where r->>'id'=x::text) or exists(select from public.modo_library_read(x)) then raise exception 'private read';end if;
 begin
  perform public.modo_library_write(gen_random_uuid(),x,'delete',1,'{}',false);
  raise exception 'private write';
 exception when others then if sqlerrm<>'forbidden' then raise;end if;end;
 perform public.modo_library_write(gen_random_uuid(),y,'patch',1,'{"favorite":true}',true);
 if not exists(select from public.modo_library_read(null,jsonb_build_object(y,2)) r where r->>'id'=y::text and not(r?'body')) then raise exception 'cache';end if;
 begin
  perform public.modo_library_write(gen_random_uuid(),y,'patch',1,'{"title":"old"}',true);
  raise exception 'lost update';
 exception when others then if sqlerrm<>'conflict' then raise;end if;end;
 perform public.modo_library_write(gen_random_uuid(),y,'delete',2,'{}',true);
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform public.modo_library_write(gen_random_uuid(),y,'restore',3,'{}',true);
 if (select count(*) from public.modo_library_read(y))<>4 or not exists(select from public.modo_library_read() r where r->>'id'=y::text and r#>>'{body,favorite}'='true' and r#>>'{body,image,1}'='b.txt:Qg==' and r->>'deleted_at' is null) then raise exception 'restore';end if;
 begin
  perform public.modo_library_write(gen_random_uuid(),y,'patch',4,'{"url":"javascript:bad"}',true);
  raise exception 'unsafe url';
 exception when others then if sqlerrm<>'invalid' then raise;end if;end;
 raise exception sqlstate 'Z9999' using message='rollback fixtures';
exception when sqlstate 'Z9999' then null;
end $test$;
