begin;
set local plpgsql.check_asserts=on;
insert into auth.users(id,email,email_confirmed_at) values
  ('20000000-0000-4000-8000-000000000001','alice@example.test',now()),
  ('20000000-0000-4000-8000-000000000002','bob@example.test',now());
set local role authenticated;
set local "request.jwt.claim.sub"='20000000-0000-4000-8000-000000000001';
select public.update_profile('Alice','Europe/Istanbul','{"daily_digest":true}');
insert into public.ai_threads(user_id,id,title)
  values(auth.uid(),'30000000-0000-4000-8000-000000000001','Private');
insert into public.ai_turns(user_id,thread_id,provider,model,prompt,reply)
  values(auth.uid(),'30000000-0000-4000-8000-000000000001','openai','fixture','private prompt','private response');
select public.save_record(public.ensure_personal_workspace(),jsonb_build_object(
  'kind','task','title','Own task','body','Unnecessary detail','due_at',now()),gen_random_uuid());
select public.save_record(public.create_team('Synthetic'),jsonb_build_object(
  'kind','task','title','Shared task','due_at',now()),gen_random_uuid());

set local role service_role;
insert into public.ai_providers(user_id,provider,model,encrypted_key,monthly_limit)
  values('20000000-0000-4000-8000-000000000001','openai','fixture','opaque-test-fixture',1);
do $$
declare a constant uuid:='20000000-0000-4000-8000-000000000001';
begin
  assert public.claim_ai_usage(a,'openai');
  assert not public.claim_ai_usage(a,'openai');
  assert not public.claim_ai_usage(a,'anthropic');
  assert not public.claim_ai_usage('20000000-0000-4000-8000-000000000002','openai');
  assert (select count(*)=1 and max(attempts)=1 from public.ai_usage);
  assert public.refresh_daily_digests()=1;
  assert public.refresh_daily_digests()=0;
end $$;

set local role authenticated;
do $$
begin
  assert (select count(*)=1 from public.ai_turns);
  assert (select jsonb_array_length(content->'records')=1 and content#>>'{records,0,title}'='Own task'
    and not (content#>'{records,0}' ? 'body') from public.daily_digests);
  assert not has_table_privilege('public.ai_providers','select');
  assert not has_table_privilege('public.ai_usage','select');
  assert not has_function_privilege('public.claim_ai_usage(uuid,text)','execute');
  assert not has_function_privilege('public.refresh_daily_digests()','execute');
end $$;
set local "request.jwt.claim.sub"='20000000-0000-4000-8000-000000000002';
do $$
begin
  assert not exists(select from public.ai_turns);
  assert not exists(select from public.ai_threads);
  assert not exists(select from public.daily_digests);
  delete from public.ai_threads;
  assert not found;
  begin
    insert into public.ai_turns(user_id,thread_id,provider,model,prompt,reply)
      values(auth.uid(),'30000000-0000-4000-8000-000000000001','fixture','fixture','a','b');
    raise exception 'foreign thread linked';
  exception when foreign_key_violation then null; end;
  begin
    perform * from public.ai_providers;
    raise exception 'secret grant bypass';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
