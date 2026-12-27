create schema modo_backup;
revoke all on schema modo_backup from public,anon,authenticated,service_role;
create table modo_backup.blocks (
 digest text primary key, payload jsonb not null
);
create table modo_backup.snapshots (
 id uuid primary key default gen_random_uuid(),
 taken timestamptz not null default clock_timestamp(),
 manifest jsonb not null, checksum text not null
);
alter table modo_backup.blocks enable row level security;
alter table modo_backup.snapshots enable row level security;
revoke all on all tables in schema modo_backup from public,anon,authenticated,service_role;

create function modo_backup.hash(doc jsonb) returns text
language sql immutable strict set search_path=pg_catalog as $$
 select encode(sha256(convert_to(doc::text,'UTF8')),'hex')
$$;

create function modo_backup.layout() returns jsonb language sql stable
set search_path=pg_catalog as $$
 select jsonb_object_agg(t,cols) from (
 select c.relname t,jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull) order by a.attnum) cols
 from pg_class c join pg_attribute a on a.attrelid=c.oid
 where c.relnamespace='modo_pilot'::regnamespace and c.relkind in ('r','p')
 and not c.relispartition and a.attnum>0 and not a.attisdropped
 group by c.relname) s
$$;

create function modo_backup.check_snapshot(sid uuid) returns boolean
language sql stable set search_path=pg_catalog as $$
 select coalesce((select checksum=modo_backup.hash(manifest)
 and manifest->'schema'=modo_backup.layout()
 and not exists(
 select from jsonb_each(manifest->'rows') t
 cross join lateral jsonb_array_elements_text(t.value) h(k)
 left join modo_backup.blocks b on b.digest=h.k
 where b.digest is null or modo_backup.hash(b.payload)<>h.k)
 from modo_backup.snapshots where id=sid),false)
$$;

create function modo_backup.capture() returns uuid language plpgsql
set search_path=pg_catalog set timezone='UTC' set datestyle='ISO, YMD' set bytea_output='hex' as $$
declare sid uuid; doc jsonb; src text; layout jsonb;
begin
 perform pg_advisory_xact_lock(3141519077);
 layout:=modo_backup.layout();
 if layout is null or (select count(*) from jsonb_object_keys(layout))<33 then raise exception 'Incomplete MODO schema'; end if;
 if exists(select from storage.objects) then raise exception 'External objects need a separate backup'; end if;
 select string_agg(format('select %L::text as tbl,to_jsonb(r) as body from modo_pilot.%I r',k,k),' union all ')
 into src from jsonb_object_keys(layout) q(k);
 -- One statement gives every module the same MVCC snapshot.
 execute format($q$
 with raw as materialized (%s),
 hashed as materialized (select tbl,body,modo_backup.hash(body) as d from raw),
 saved as (insert into modo_backup.blocks(digest,payload)
 select d,body from hashed on conflict do nothing)
 select jsonb_build_object('schema',$1,'rows',coalesce(jsonb_object_agg(tbl,ids),'{}'::jsonb))
 from (select tbl,jsonb_agg(d order by d) ids from hashed group by tbl) a
 $q$,src) into doc using layout;
 insert into modo_backup.snapshots(manifest,checksum) values(doc,modo_backup.hash(doc)) returning id into sid;
 if not modo_backup.check_snapshot(sid) then raise exception 'Snapshot verification failed'; end if;
 delete from modo_backup.snapshots where taken<clock_timestamp()-interval '30 days' and id<>sid;
 delete from modo_backup.blocks b where not exists (
 select from modo_backup.snapshots s cross join lateral jsonb_each(s.manifest->'rows') t
 cross join lateral jsonb_array_elements_text(t.value) h(k) where h.k=b.digest);
 return sid;
end $$;
-- Rehearse restoration without writing to any live table.
create function modo_backup.rehearse(sid uuid) returns integer language plpgsql
set search_path=pg_catalog set timezone='UTC' set datestyle='ISO, YMD' set bytea_output='hex' as $$
declare doc jsonb; t text; ids jsonb; actual jsonb; n integer:=0;
begin
 perform pg_advisory_xact_lock(3141519077);
 if not modo_backup.check_snapshot(sid) then raise exception 'Missing, damaged or incompatible snapshot'; end if;
 select manifest into strict doc from modo_backup.snapshots where id=sid;
 for t in select jsonb_object_keys(doc->'schema') loop
  ids:=coalesce(doc->'rows'->t,'[]'::jsonb);
  execute format('create temp table %I (like modo_pilot.%I including constraints including indexes) on commit drop','restore_'||t,t);
  execute format('insert into pg_temp.%I select (jsonb_populate_record(null::modo_pilot.%I,b.payload)).*
   from jsonb_array_elements_text($1) h(k) join modo_backup.blocks b on b.digest=h.k','restore_'||t,t) using ids;
  execute format('select coalesce(jsonb_agg(d order by d),''[]''::jsonb) from
   (select modo_backup.hash(to_jsonb(r)) d from pg_temp.%I r) x','restore_'||t) into actual;
  if actual<>ids then raise exception 'Restore mismatch: %',t; end if;
  n:=n+1;
 end loop;
 return n;
end $$;
revoke all on all functions in schema modo_backup from public,anon,authenticated,service_role;
-- 03:15 Asia/Yekaterinburg when pg_cron uses UTC.
do $$
begin
 if coalesce(current_setting('cron.timezone',true),'GMT') not in ('UTC','GMT','Etc/UTC') then raise exception 'Check cron timezone'; end if;
 perform modo_backup.rehearse(modo_backup.capture());
 perform cron.schedule('modo-backup-daily-v1','15 22 * * *','select modo_backup.capture()');
end $$;
