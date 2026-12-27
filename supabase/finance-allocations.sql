create table modo_pilot.allocations(owner_id uuid references auth.users on delete cascade,period date,source text check(source in ('advance','salary','other')),rev bigint not null,items jsonb not null,primary key(owner_id,period,source));
alter table modo_pilot.allocations enable row level security;
revoke all on modo_pilot.allocations from public,anon,authenticated;
create function public.modo_allocations_read(p_month date,p_source text) returns table(rev bigint,items jsonb) language sql stable security definer set search_path='' as $$
select a.rev,a.items from modo_pilot.allocations a where owner_id=auth.uid() and period=p_month and source=p_source
$$;
create function public.modo_allocations_write(p_month date,p_source text,p_rev bigint,p_items jsonb) returns bigint language plpgsql security definer set search_path='' as $$
declare v bigint; item jsonb;
begin
if auth.uid() is null or extract(day from p_month)<>1 or jsonb_typeof(p_items) is distinct from 'array' then raise exception 'invalid';end if;
for item in select value from jsonb_array_elements(p_items) loop
if jsonb_typeof(item->'text') is distinct from 'string' or length(trim(item->>'text')) not between 1 and 500 or not(item ? 'state') or item->'state' not in ('0'::jsonb,'1'::jsonb,'2'::jsonb) or item-array['text','state']<>'{}' then raise exception 'invalid';end if;
end loop;
if p_rev=0 then
insert into modo_pilot.allocations values(auth.uid(),p_month,p_source,1,p_items) on conflict do nothing returning rev into v;
else
update modo_pilot.allocations set items=p_items,rev=rev+1 where owner_id=auth.uid() and period=p_month and source=p_source and rev=p_rev returning rev into v;
end if;
if v is null then raise exception 'conflict';end if;return v;end$$;
revoke all on function public.modo_allocations_read(date,text),public.modo_allocations_write(date,text,bigint,jsonb) from public,anon;
grant execute on function public.modo_allocations_read(date,text),public.modo_allocations_write(date,text,bigint,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION public.modo_gate()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m text; path text:=current_setting('request.path',true);
begin
 if auth.uid() is null then return; end if;
 select access_mode into m from modo_pilot.managed_accounts where uid=auth.uid();
 if m is null then return; end if;
 if m='blocked' or path is null or path !~ '^/rpc/modo_((pilot|categories|finance|habits|plans|plants|library|calendar|growth|allocations)_read|pilot_seat|solo_profile|change_login)$' and
 (m<>'edit' or path !~ '^/rpc/modo_((pilot|categories|finance|habits|plans|plants|library|calendar|growth|allocations)_write|pilot_empty_trash|series_manage)$')
 then raise insufficient_privilege; end if;
end $function$
;
notify pgrst,'reload schema';