CREATE OR REPLACE FUNCTION public.modo_pilot_write(p_op uuid, p_task uuid, p_action text, p_base bigint, p_patch jsonb, p_shared boolean DEFAULT false)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); h uuid; t modo_pilot.tasks; prev modo_pilot.operations; stamp timestamptz; digest bytea;
begin
 if u is null or p_op is null or p_task is null or p_base is null or p_shared is null or p_action is null or p_action not in ('create','patch','delete','restore') or p_patch is null or jsonb_typeof(p_patch)<>'object' or length(p_patch::text)>16000 or p_patch-array['title','notes','due','category','done','doneAt','createdAt','priority','assignee','time','repeat','checks','subtasks','links']::text[]<>'{}'::jsonb then raise exception 'invalid'; end if;
 select household into h from modo_pilot.members where uid=u for share;
 if p_shared and h is null then raise exception 'forbidden'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_task::text,0));
 select * into t from modo_pilot.tasks where id=p_task for update;
 if found then
 if not coalesce(t.owner_id=u or t.household=h,false) or p_shared<>(t.household is not null) or t.deleted_at<=clock_timestamp()-interval '168 hours' then raise exception 'forbidden'; end if;
 elsif p_action<>'create' or exists(select from modo_pilot.retired_ids where id=p_task) then raise exception 'forbidden'; end if;
 digest:=sha256(convert_to(jsonb_build_array(p_task,p_action,p_base,p_patch,p_shared)::text,'UTF8'));
 select * into prev from modo_pilot.operations where uid=u and op_id=p_op;
 if found then if prev.request_hash<>digest then raise exception 'operation mismatch'; end if; return prev.version; end if;
 stamp:=clock_timestamp();
 if p_action='create' then
 if p_base<>0 or t.id is not null then raise exception 'conflict'; end if;
 t.id:=p_task; t.owner_id:=case when not p_shared then u end; t.household:=case when p_shared then h end; t.version:=0; t.body:=p_patch;
 else
 if p_base<>t.version or (t.deleted_at is not null)<>(p_action='restore') then raise exception 'conflict'; end if;
 if p_action='patch' then if p_patch ? 'createdAt' then raise exception 'invalid'; end if; t.body:=t.body||p_patch;
 elsif p_patch<>'{}' then raise exception 'invalid';
 elsif p_action='delete' then t.deleted_at:=stamp; else t.deleted_at:=null; end if;
 end if;
 if jsonb_typeof(t.body->'title') is distinct from 'string' or btrim(t.body->>'title')='' or exists(select from jsonb_each(t.body) where jsonb_typeof(value)<>case when key='done' then 'boolean' when key in ('createdAt','doneAt') then 'number' else 'string' end) then raise exception 'invalid'; end if;
 if coalesce(t.body->>'priority','') not in ('','low','normal','high')
 or coalesce(t.body->>'assignee','') not in ('','1','2','both')
 or (not p_shared and coalesce(t.body->>'assignee','')<>'')
 or (coalesce(t.body->>'time','')<>'' and (coalesce(t.body->>'due','')='' or (t.body->>'time')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$'))
 or length(t.body::text)>15000 or length(t.body->>'checks')>3900 or length(t.body->>'subtasks')>3900
 or (coalesce(t.body->>'links','')<>'' and (t.body->>'links')!~'^(habits|finance|plants|growth|library|calendar):[a-f0-9-]{36}(,(habits|finance|plants|growth|library|calendar):[a-f0-9-]{36}){0,9}$')
 then raise exception 'invalid';end if;
 if coalesce(t.body->>'repeat','')<>'' then
  declare s jsonb;
  begin
   s:=(t.body->>'repeat')::jsonb;
   if jsonb_typeof(s)<>'object' or not(s ?& array['date','rule','days','step','until'])
    or s-array['date','rule','days','step','until']<>'{}' or exists(select from jsonb_each(s) where jsonb_typeof(value)<>'string')
    or s->>'rule' not in ('daily','weekly','weekdays','monthly','yearly','custom')
    or s->>'days' !~ '^[1-7]{0,7}$' or (s->>'rule'='weekdays' and s->>'days'='')
    or s->>'step' !~ '^[1-9][0-9]{0,3}$'
    or s->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or coalesce(t.body->>'due','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or (s->>'date')::date>(t.body->>'due')::date
    or (s->>'until'<>'' and (s->>'until')::date<(t.body->>'due')::date)
   then raise exception 'invalid';end if;
  exception when others then raise exception 'invalid';end;
 end if;
 t.version:=t.version+1;t.changed_by:=u;t.changed_at:=stamp;
 if p_action='create' then insert into modo_pilot.tasks select t.*;
 else update modo_pilot.tasks set body=t.body,version=t.version,changed_by=u,changed_at=stamp,deleted_at=t.deleted_at where id=p_task; end if;
 insert into modo_pilot.revisions values(p_task,t.version,t.body,u,stamp,t.deleted_at);
 insert into modo_pilot.operations values(u,p_op,p_task,digest,t.version); return t.version;
end $function$
;
create function public.modo_pilot_seat() returns smallint language sql stable security definer set search_path='' as $$
 select seat::smallint from modo_pilot.members where uid=auth.uid()
$$;
revoke all on function public.modo_pilot_seat() from public,anon;
grant execute on function public.modo_pilot_seat() to authenticated;
