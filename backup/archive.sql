-- Private key material is generated inside the database and never committed.
do $$
begin
 perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'modo_archive_password_v1');
end $$;

create function modo_backup.pack(sid uuid) returns jsonb language sql stable
set search_path=pg_catalog as $$
 select jsonb_build_object('format','modo-pilot-v1','id',s.id,'taken',s.taken,'checksum',s.checksum,
 'manifest',s.manifest,'blocks',coalesce((
 select jsonb_object_agg(b.digest,b.payload) from modo_backup.blocks b where b.digest in (
 select h.k from jsonb_each(s.manifest->'rows') t cross join lateral jsonb_array_elements_text(t.value) h(k)
 )), '{}'::jsonb)) from modo_backup.snapshots s where s.id=sid
$$;
revoke all on function modo_backup.pack(uuid) from public,anon,authenticated,service_role;

create function modo_backup.archive() returns jsonb
language plpgsql security invoker set search_path=pg_catalog set timezone='UTC' as $$
declare sid uuid; pw text; packet bytea; doc jsonb;
begin
 select id into strict sid from modo_backup.snapshots where taken>now()-interval '26 hours' order by taken desc limit 1;
 if not modo_backup.check_snapshot(sid) then raise exception 'Snapshot unavailable'; end if;
 select decrypted_secret into strict pw from vault.decrypted_secrets where name='modo_archive_password_v1';
 doc:=modo_backup.pack(sid);
 if doc is null then raise exception 'Missing snapshot'; end if;
 packet:=extensions.pgp_sym_encrypt(doc::text,pw,'cipher-algo=aes256,compress-algo=1,unicode-mode=1');
 if extensions.pgp_sym_decrypt(packet,pw)::jsonb is distinct from doc then raise exception 'Verification failed'; end if;
 return jsonb_build_object('id',sid,'sha256',encode(sha256(packet),'hex'),'data',encode(packet,'base64'));
end $$;
revoke all on function modo_backup.archive() from public,anon,authenticated,service_role;
do $$
declare r jsonb;
begin
 r:=modo_backup.archive();
 if (r->>'sha256') is distinct from encode(sha256(decode(r->>'data','base64')),'hex') then raise exception 'bad transfer'; end if;
end $$;
