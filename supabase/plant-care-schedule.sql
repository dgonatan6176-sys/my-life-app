CREATE OR REPLACE FUNCTION public.modo_plants_write(p_op uuid, p_task uuid, p_action text, p_base bigint, p_patch jsonb, p_shared boolean DEFAULT false)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid();h uuid;t modo_pilot.plants;prev modo_pilot.plant_ops;digest bytea;kv record;pic jsonb; notice jsonb;
begin
 if u is null or p_op is null or p_task is null or p_base is null or p_shared is null or p_action is null
 or p_action not in ('create','patch','delete','restore') or jsonb_typeof(p_patch) is distinct from 'object'
 or octet_length(p_patch::text)>1048576 then raise exception 'invalid';end if;
 select household into h from modo_pilot.members where uid=u for share;
 if p_shared and h is null then raise exception 'forbidden';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_task::text,7));
 select * into t from modo_pilot.plants where id=p_task for update;
 if found then
  if not coalesce(t.owner_id=u or t.household=h,false) or p_shared<>(t.household is not null) then raise exception 'forbidden';end if;
 elsif p_action<>'create' then raise exception 'forbidden';end if;
 digest:=sha256(convert_to(jsonb_build_array(p_task,p_action,p_base,p_patch,p_shared)::text,'UTF8'));
 select * into prev from modo_pilot.plant_ops where uid=u and op_id=p_op;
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
   if p_patch ? 'createdAt' then raise exception 'invalid';end if;
   t.body:=t.body||p_patch;
  elsif p_patch<>'{}' then raise exception 'invalid';
  elsif p_action='delete' then t.deleted_at:=clock_timestamp();else t.deleted_at:=null;end if;
 end if;
 if not(t.body ?& array['title','notes','createdAt','image','reminder','reminderText'])
 or jsonb_typeof(t.body->'title')<>'string' or length(btrim(t.body->>'title')) not between 1 and 60
 or jsonb_typeof(t.body->'notes')<>'string' or length(t.body->>'notes')>2000
 or jsonb_typeof(t.body->'createdAt')<>'number' or jsonb_typeof(t.body->'reminderText')<>'string'
 or length(t.body->>'reminderText')>120 or jsonb_typeof(t.body->'reminder')<>'string'
 then raise exception 'invalid';end if;
 if t.body->>'reminder'<>'' then
  if (t.body->>'reminder')!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'invalid';end if;
  perform (t.body->>'reminder')::date;
 end if;
 pic:=t.body->'image';
 if pic->>'kind'='photo' then
  if jsonb_typeof(pic->'data') is distinct from 'string' or length(pic->>'data')>210000 or
    left(pic->>'data',23)<>'data:image/jpeg;base64,' or substring(pic->>'data',24)!~'^/9j/[A-Za-z0-9+/=]+$'
    or pic-array['kind','data']<>'{}' then raise exception 'invalid';end if;
 elsif pic->>'kind'='lib' then
  if jsonb_typeof(pic->'id') is distinct from 'string' or (pic->>'id')!~'^[a-z0-9:_-]{1,40}$'
  or jsonb_typeof(pic->'auto') is distinct from 'boolean' or pic-array['kind','id','auto']<>'{}' then raise exception 'invalid';end if;
 else raise exception 'invalid';end if;
 if t.body ? 'careSchedule' then
  if jsonb_typeof(t.body->'careSchedule') <> 'array' or jsonb_array_length(t.body->'careSchedule')>12 then raise exception 'invalid';end if;
  for notice in select value from jsonb_array_elements(t.body->'careSchedule') loop
    if jsonb_typeof(notice)<>'object' or notice-array['date','label','days','kind']<>'{}'::jsonb
      or (notice ? 'kind' and (jsonb_typeof(notice->'kind')<>'string' or notice->>'kind' not in ('water','feed','other')))
      or jsonb_typeof(notice->'date') is distinct from 'string' or (notice->>'date') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or jsonb_typeof(notice->'label') is distinct from 'string' or length(notice->>'label')>120
      or jsonb_typeof(notice->'days') is distinct from 'number' or (notice->>'days') !~ '^[0-9]{1,3}$'
      or (notice->>'days')::int>365 then raise exception 'invalid';end if;
    perform (notice->>'date')::date;
  end loop;
 end if;
 for kv in select * from jsonb_each(p_patch) loop
  if kv.key='careSchedule' then continue;end if;
  if kv.key in ('title','notes','createdAt','image','reminder','reminderText') then continue;end if;
  if kv.key!~'^[wf]_[a-zA-Z0-9_-]{1,80}$' then raise exception 'invalid';end if;
  if kv.value='null' then continue;end if;
  if jsonb_typeof(kv.value)<>'object' or kv.value-array['date','note','createdAt','fertilizer']<>'{}'
  or jsonb_typeof(kv.value->'date') is distinct from 'string' or (kv.value->>'date')!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  or jsonb_typeof(kv.value->'createdAt') is distinct from 'number'
  or jsonb_typeof(kv.value->'note') is distinct from 'string' or length(kv.value->>'note')>500
  or (kv.value?'fertilizer' and (jsonb_typeof(kv.value->'fertilizer')<>'string' or length(kv.value->>'fertilizer')>60))
  then raise exception 'invalid';end if;
  perform (kv.value->>'date')::date;
 end loop;
 t.version:=t.version+1;t.changed_by:=u;t.changed_at:=clock_timestamp();
 if p_action='create' then insert into modo_pilot.plants select t.*;
 else update modo_pilot.plants set body=t.body,version=t.version,changed_by=u,changed_at=t.changed_at,deleted_at=t.deleted_at where id=p_task;end if;
 -- Keep the change, not a second copy of the photo on every watering.
 insert into modo_pilot.plant_versions values(p_task,t.version,(p_patch-'image')||
 jsonb_build_object('title',t.body->>'title','imageChanged',p_patch?'image','action',p_action),u,t.changed_at,t.deleted_at);
 insert into modo_pilot.plant_ops values(u,p_op,digest,t.version);
 return t.version;
exception when datetime_field_overflow or invalid_datetime_format then raise exception 'invalid';
end $function$
;