-- Only invalidate a module. Clients read actual data through the scoped RPC.
create schema modo_live;
revoke all on schema modo_live from public,anon,authenticated;
grant usage on schema modo_live to authenticated;
create table modo_live.signals (
 recipient uuid not null,
 module text not null,
 revision bigint not null default 1,
 primary key(recipient,module)
);
alter table modo_live.signals enable row level security;
revoke all on modo_live.signals from public,anon,authenticated;
grant select on modo_live.signals to authenticated;
create policy own_signals on modo_live.signals for select to authenticated
 using (recipient=(select auth.uid()));
alter publication supabase_realtime add table modo_live.signals;

create function modo_pilot.signal_change() returns trigger
language plpgsql security definer set search_path='' as $$
declare target_uid uuid; personal uuid; family uuid;
begin
 if tg_op='DELETE' then
   personal:=old.owner_id; family:=old.household;
 else
   personal:=new.owner_id; family:=new.household;
 end if;
 for target_uid in
   select personal where personal is not null
   union
   select uid from modo_pilot.members where household=family and personal is null order by 1
 loop
   insert into modo_live.signals(recipient,module) values(target_uid,tg_table_name)
   on conflict(recipient,module) do update set revision=modo_live.signals.revision+1;
 end loop;
 return null;
exception when others then
 -- A realtime outage must not block ordinary writes. Clients also poll.
 raise warning 'MODO realtime unavailable: %',SQLSTATE;
 return null;
end $$;
revoke all on function modo_pilot.signal_change() from public,anon,authenticated,service_role;
create trigger modo_signal after insert or update or delete on modo_pilot.tasks
for each row execute function modo_pilot.signal_change();
create trigger modo_signal after insert or update or delete on modo_pilot.habits
for each row execute function modo_pilot.signal_change();
create trigger modo_signal after insert or update or delete on modo_pilot.categories
for each row execute function modo_pilot.signal_change();
create trigger modo_signal after insert or update or delete on modo_pilot.plans
for each row execute function modo_pilot.signal_change();
create trigger modo_signal after insert or update or delete on modo_pilot.finance
for each row execute function modo_pilot.signal_change();
create trigger modo_signal after insert or update or delete on modo_pilot.series
for each row execute function modo_pilot.signal_change();
create trigger modo_signal after insert or update or delete on modo_pilot.plants
for each row execute function modo_pilot.signal_change();
create trigger modo_signal after insert or update or delete on modo_pilot.growth
for each row execute function modo_pilot.signal_change();
create trigger modo_signal after insert or update or delete on modo_pilot.library
for each row execute function modo_pilot.signal_change();
create trigger modo_signal after insert or update or delete on modo_pilot.calendar
for each row execute function modo_pilot.signal_change();
