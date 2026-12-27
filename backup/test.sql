-- Run in an isolated test database after snapshots.sql, not on production.
begin;
do $$
declare a uuid; b uuid; k text; n int;
begin
 a:=modo_backup.capture();
 select count(*) into n from modo_backup.blocks;
 if n=0 then raise exception 'empty';end if;
 update modo_backup.snapshots set taken=now()-interval '31 days' where id=a;
 insert into modo_backup.blocks values ('obsolete','{}');
 b:=modo_backup.capture();
 if exists(select from modo_backup.snapshots where id=a) or (select count(*) from modo_backup.blocks)<>n or not modo_backup.check_snapshot(b) then raise exception 'retention';end if;
 select digest into k from modo_backup.blocks limit 1;
 update modo_backup.blocks set payload='{}' where digest=k;
 if modo_backup.check_snapshot(b) then raise exception 'corruption';end if;
 if exists(select from unnest(array['anon','authenticated','service_role']) r where has_schema_privilege(r,'modo_backup','usage') or has_table_privilege(r,'modo_backup.blocks','select') or has_function_privilege(r,'modo_backup.capture()','execute')) then raise exception 'access';end if;
end $$;
rollback;
