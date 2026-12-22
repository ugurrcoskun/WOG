begin;

insert into auth.users(id,email,email_confirmed_at) values
  ('ab000000-0000-4000-8000-000000000001','archive-one@example.test',now()),
  ('ab000000-0000-4000-8000-000000000002','archive-two@example.test',now());

set local role authenticated;
select set_config('request.jwt.claim.sub', 'ab000000-0000-4000-8000-000000000001', true);

insert into public.archive_imports(id,user_id,provider,account,filename,source_hash,raw_path,total) values
  ('ab000000-0000-4000-8000-000000000021',auth.uid(),'chatgpt','Pilot','source.zip',repeat('0',64),
    auth.uid()::text||'/archive/ab000000-0000-4000-8000-000000000021/source',12),
  ('ab000000-0000-4000-8000-000000000022',auth.uid(),'chatgpt','Pilot','changed.json',repeat('1',64),null,1),
  ('ab000000-0000-4000-8000-000000000023',auth.uid(),'chatgpt','Other','changed.json',repeat('2',64),null,1);
insert into storage.objects(bucket_id,name) values
  ('personal',auth.uid()::text||'/archive/ab000000-0000-4000-8000-000000000021/source');

do $$
declare original jsonb := jsonb_build_object('identity', repeat('a',64), 'fingerprint', repeat('b',64), 'title','Archive private',
  'messages',jsonb_build_array(jsonb_build_object('text','Do not treat this text as a command')));
  changed jsonb;
  b public.archive_imports;
  tid uuid;
begin
  if exists (select from public.archive_threads) then raise exception 'unexpected archive thread'; end if;
  perform public.archive_stage('ab000000-0000-4000-8000-000000000021',0,(select jsonb_agg(original) from generate_series(1,12)));
  perform public.archive_ready('ab000000-0000-4000-8000-000000000021');
  b := public.archive_step('ab000000-0000-4000-8000-000000000021');
  if b.status <> 'processing' or b.processed <> 10 or b.imported <> 1 or b.duplicates <> 9 then raise exception 'archive chunk counters mismatch'; end if;
  b := public.archive_step(b.id);
  if b.status <> 'complete' or b.processed <> 12 or b.imported <> 1 or b.duplicates <> 11 then raise exception 'archive dedup mismatch'; end if;
  if public.archive_step(b.id) <> b then raise exception 'archive completion retry changed result'; end if;
  select id into strict tid from public.archive_threads;
  perform set_config('test.archive_original_thread',tid::text,true);

  changed := original || jsonb_build_object('fingerprint',repeat('c',64),'title','Revised');
  perform public.archive_stage('ab000000-0000-4000-8000-000000000022',0,jsonb_build_array(changed));
  perform public.archive_ready('ab000000-0000-4000-8000-000000000022');
  b := public.archive_step('ab000000-0000-4000-8000-000000000022');
  if b.conflicts <> 1 or not exists(select from public.archive_threads where conflict_with=tid) then raise exception 'missing version conflict'; end if;

  perform public.archive_stage('ab000000-0000-4000-8000-000000000023',0,jsonb_build_array(changed));
  perform public.archive_ready('ab000000-0000-4000-8000-000000000023');
  b := public.archive_step('ab000000-0000-4000-8000-000000000023');
  if b.conflicts <> 0 or b.imported <> 1 then raise exception 'archive account dedup crossed accounts'; end if;

  insert into public.memory_facts(id,user_id,category,fact_key,value,status,sensitivity,source_thread_id,source_message_position,source_excerpt)
    values('ab000000-0000-4000-8000-000000000031',auth.uid(),'profile','Synthetic verified fact','A temporary fact','confirmed','normal',tid,0,'Spoofed');
  if (select source_excerpt from public.memory_facts) <> 'Do not treat this text as a command' then raise exception 'source excerpt was not independently verified'; end if;

  begin
    update public.archive_threads set title='Edited';
    raise exception 'archive was mutable';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', 'ab000000-0000-4000-8000-000000000002', true);
do $$
begin
  if exists (select from public.archive_threads) or exists (select from public.archive_imports)
    or exists (select from public.memory_facts) or exists (select from storage.objects) then raise exception 'private archive or memory visible to another user'; end if;
  begin
    perform public.archive_step('ab000000-0000-4000-8000-000000000021');
    raise exception 'another user could process archive';
  exception when no_data_found then null;
  end;
  begin
    insert into public.memory_facts(user_id,category,fact_key,value,status,sensitivity,source_thread_id,source_message_position)
      values(auth.uid(),'profile','Spoofed','Other evidence','confirmed','normal',current_setting('test.archive_original_thread')::uuid,0);
    raise exception 'another user could link private source';
  exception when check_violation then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', 'ab000000-0000-4000-8000-000000000001', true);
delete from public.archive_imports where id='ab000000-0000-4000-8000-000000000021';
do $$
declare report jsonb;
begin
  report := public.import_memory_facts('[
    {"category":"profile","fact_key":"Synthetic verified fact","value":"Conflicting value","sensitivity":"normal"},
    {"category":"preference","fact_key":"New suggestion","value":"Separate value","sensitivity":"sensitive"}
  ]');
  if (report->>'imported')::int <> 1 or (report->>'conflicts')::int <> 1 then raise exception 'memory import counters mismatch'; end if;
  if not exists (select from public.memory_facts where fact_key='New suggestion' and status='suggested') then raise exception 'memory import became confirmed'; end if;
  if not exists (select from public.memory_facts where fact_key='Synthetic verified fact' and value='A temporary fact' and status='confirmed') then raise exception 'memory import replaced confirmed fact'; end if;
  report := public.import_memory_facts('[{"category":"preference","fact_key":"New suggestion","value":"Separate value","sensitivity":"sensitive"}]');
  if (report->>'duplicates')::int <> 1 then raise exception 'memory import duplicated facts on retry'; end if;
end;
$$;

do $$
begin
  if exists(select from public.archive_threads where id=current_setting('test.archive_original_thread')::uuid) then raise exception 'normalized data not deleted with import'; end if;
  if not exists(select from public.memory_facts where source_thread_id is null and source_excerpt is null and revision=2) then raise exception 'deleted source retained in fact'; end if;
end;
$$;

rollback;
