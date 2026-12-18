-- Isolated recovery database only. Bind decrypted JSON as a parameter.
-- Requires the matching modo_pilot schema and backup/snapshots.sql functions.
create function modo_backup.test_import(doc jsonb) returns integer
language plpgsql security invoker set search_path=pg_catalog as $$
declare sid uuid:=gen_random_uuid(); n integer;
begin
 if doc->>'format' is distinct from 'modo-pilot-v1'
 or doc->>'checksum' is distinct from modo_backup.hash(doc->'manifest')
 or doc->'manifest'->'schema' is distinct from modo_backup.layout()
 or jsonb_typeof(doc->'manifest'->'rows') is distinct from 'object'
 or exists(select from jsonb_object_keys(doc->'manifest'->'rows') t(k) where not (doc->'manifest'->'schema' ? k))
 then raise exception 'Incompatible archive';end if;
 if exists(select from modo_backup.snapshots) or exists(select from modo_backup.blocks)
 then raise exception 'Requires an empty isolated backup schema'; end if;
 insert into modo_backup.blocks select key,value from jsonb_each(doc->'blocks');
 insert into modo_backup.snapshots(id,manifest,checksum) values(sid,doc->'manifest',doc->>'checksum');
 n:=modo_backup.rehearse(sid);
 return n;
end $$;
revoke all on function modo_backup.test_import(jsonb) from public,anon,authenticated,service_role;
