-- Synthetic actors only. The test runner creates a one-use cluster, never a remote DB.
begin;
set local plpgsql.check_asserts=on;
insert into auth.users(id,email,email_confirmed_at) values
  ('00000000-0000-4000-8000-000000000001','alice@example.test',now()),
  ('00000000-0000-4000-8000-000000000002','bob@example.test',now()),
  ('00000000-0000-4000-8000-000000000003','cem@example.test',now()),
  ('00000000-0000-4000-8000-000000000004','unverified@example.test',null);

-- Security invoker: assertions execute as each simulated caller. Any other SQLSTATE
-- (including broken functions) is a test failure, not an authorization success.
create function pg_temp.must_fail(statement text,expected text default '42501')
returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlstate=expected then return; end if;
    raise;
  end;
  raise exception 'Expected operation to fail with %',expected;
end $$;

do $$
declare personal uuid;
begin
  assert (select count(*)=3 from public.profiles), 'unverified user provisioned';
  assert (select count(*)=3 from public.calendars where type='personal');
  assert (select count(*)=2 and bool_and(not public) from storage.buckets where id in ('personal','documents'));
  select id into personal from public.workspaces where owner_user_id='00000000-0000-4000-8000-000000000001';
  perform pg_temp.must_fail(format('insert into public.workspace_members(workspace_id,user_id,role) values(%L,%L,''member'')',
    personal,'00000000-0000-4000-8000-000000000002'));
end $$;

set local role anon;
select pg_temp.must_fail('select * from public.records');
select pg_temp.must_fail('select public.create_team(''public'')');
select pg_temp.must_fail('select public.ensure_personal_workspace()');
select pg_temp.must_fail('select public.accept_invite(''guess'')');
select pg_temp.must_fail('select public.save_record(gen_random_uuid(),''{}'',gen_random_uuid())');
set local role authenticated;
do $$
declare
  alice constant uuid:='00000000-0000-4000-8000-000000000001';
  bob constant uuid:='00000000-0000-4000-8000-000000000002';
  cem constant uuid:='00000000-0000-4000-8000-000000000003';
  unverified constant uuid:='00000000-0000-4000-8000-000000000004';
  personal uuid; personal_calendar uuid; bob_home uuid; centerp uuid; other_team uuid;
  secret_note uuid; private_project uuid; meeting uuid; task_id uuid; app_id uuid;
  token text; expired text; revoked text; invitation jsonb; response jsonb;
  request_key uuid:=gen_random_uuid();
  event jsonb:='{"kind":"event","title":"Gizli kişisel toplantı","starts_at":"2030-01-01T10:00:00+03:00","ends_at":"2030-01-01T11:00:00+03:00"}';
  team_event jsonb:='{"kind":"event","title":"Ekip TOPLANTISI","starts_at":"2030-01-01T11:00:00+03:00","ends_at":"2030-01-01T12:00:00+03:00"}';
  doc text; visible_busy jsonb;
begin
  perform set_config('request.jwt.claim.sub',unverified::text,true);
  perform pg_temp.must_fail('select public.ensure_personal_workspace()');
  perform pg_temp.must_fail('select public.create_team(''No'')');
  perform set_config('request.jwt.claim.sub',alice::text,true);
  personal:=public.ensure_personal_workspace();
  assert personal=public.ensure_personal_workspace();
  assert (select count(*)=1 from public.workspaces);
  select id into strict personal_calendar from public.calendars where workspace_id=personal;
  perform public.update_profile('Alice','Europe/Istanbul','{"theme":"dark"}');
  perform pg_temp.must_fail(format('select private.provision_user(%L)',bob));
  perform pg_temp.must_fail('select * from private.record_requests');
  perform pg_temp.must_fail('select token_hash from public.workspace_invites');
  perform pg_temp.must_fail('insert into public.workspaces default values');
  perform pg_temp.must_fail('insert into public.records default values');
  perform pg_temp.must_fail('delete from public.records');
  perform pg_temp.must_fail('update public.records set workspace_id=gen_random_uuid()');
  perform pg_temp.must_fail('update public.workspace_members set role=''admin''');
  perform pg_temp.must_fail('insert into public.workspace_members default values');
  perform pg_temp.must_fail(format('select public.invite_member(%L,''bob@example.test'',''member'')',personal));
  perform pg_temp.must_fail(format('select public.set_member_role(%L,%L,''revoked'')',personal,alice));
  perform pg_temp.must_fail(format('select public.update_profile(''Alice'',%L,''{}'')','Not/AZone'),'22023');

  response:=public.save_record(personal,'{"kind":"note","title":"Private","body":"unfindable"}',request_key);
  assert response->>'status'='created';
  secret_note:=(response#>>'{record,id}')::uuid;
  response:=public.save_record(personal,'{"kind":"note","title":"Private","body":"unfindable"}',request_key);
  assert response->>'replayed'='true' and (response#>>'{record,id}')::uuid=secret_note;
  perform pg_temp.must_fail(format('select public.save_record(%L,%L,%L)',personal,'{"kind":"note","title":"Other"}',request_key),'22023');
  assert (select count(*)=1 from public.records);
  private_project:=(public.save_record(personal,'{"kind":"project","title":"Private project"}',gen_random_uuid())#>>'{record,id}')::uuid;
  assert public.save_record(personal,event,gen_random_uuid())->>'status'='created';
  insert into storage.objects(bucket_id,name) values('personal',alice||'/archive/batch/source'),('documents',personal||'/'||secret_note||'/cv.pdf');
  perform pg_temp.must_fail(format('insert into storage.objects(bucket_id,name) values(''personal'',%L)',alice||'/../other'));
  perform pg_temp.must_fail(format('select public.delete_record(%L,%L,1)',personal,secret_note),'23503');

  perform set_config('request.jwt.claim.sub',bob::text,true);
  bob_home:=public.ensure_personal_workspace();
  centerp:=public.create_team('Centerp');
  assert (select count(*)=1 from public.profiles) and not exists(select from public.profiles where user_id=alice);
  assert not exists(select from public.records where id=secret_note or to_tsvector('simple',title||' '||body) @@ plainto_tsquery('simple','unfindable'));
  assert not exists(select from public.calendars where id=personal_calendar);
  assert not exists(select from storage.objects);
  assert not exists(select from public.team_members(personal));
  perform pg_temp.must_fail(format('select public.delete_record(%L,%L,1)',personal,secret_note));
  perform pg_temp.must_fail(format('select public.save_record(%L,%L,gen_random_uuid(),%L,1)',centerp,'{"title":"spoof"}',secret_note));
  perform pg_temp.must_fail(format('insert into storage.objects(bucket_id,name) values(''personal'',%L)',alice||'/guess'));
  perform pg_temp.must_fail(format('insert into storage.objects(bucket_id,name) values(''documents'',%L)',centerp||'/'||secret_note||'/guess'));
  delete from storage.objects;
  assert not found;
  invitation:=public.invite_member(centerp,'  ALICE@Example.test  ','member');
  token:=invitation->>'token';
  assert length(token)=64 and invitation->>'expires_at' is not null;
  assert (select normalized_email='alice@example.test' and role='member' from public.workspace_invites where id=(invitation->>'id')::uuid);
  invitation:=public.invite_member(centerp,'cem@example.test','viewer');
  revoked:=invitation->>'token';
  perform public.revoke_invite((invitation->>'id')::uuid);
  invitation:=public.invite_member(centerp,'unverified@example.test','viewer');
  perform set_config('request.jwt.claim.sub',unverified::text,true);
  perform pg_temp.must_fail(format('select public.accept_invite(%L)',invitation->>'token'));
  perform set_config('request.jwt.claim.sub',cem::text,true);
  other_team:=public.create_team('OtherTeam');
  perform pg_temp.must_fail(format('select public.accept_invite(%L)',token));
  perform pg_temp.must_fail(format('select public.accept_invite(%L)',revoked));
  perform pg_temp.must_fail(format('select public.save_record(%L,%L,gen_random_uuid())',centerp,team_event));
  assert not exists(select from public.workspaces where id=centerp);

  perform set_config('request.jwt.claim.sub',alice::text,true);
  assert public.accept_invite(token)=centerp;
  perform pg_temp.must_fail(format('select public.accept_invite(%L)',token));
  assert (select count(*)=2 from public.team_members(centerp));
  assert not exists(select from public.workspace_invites where workspace_id=centerp);
  assert not exists(select from public.workspace_audit where workspace_id=centerp);
  assert (select count(*)=2 from storage.objects), 'unauthorized DELETE reached private files';
  perform pg_temp.must_fail(format('select public.set_member_role(%L,%L,''admin'')',centerp,alice));
  perform pg_temp.must_fail(format('select public.invite_member(%L,''cem@example.test'',''viewer'')',centerp));
  for response in select value from jsonb_array_elements(jsonb_build_array(
    jsonb_build_object('created_by',bob),jsonb_build_object('workspace_id',personal),jsonb_build_object('project_id',private_project),
    jsonb_build_object('assignee_user_id',cem),jsonb_build_object('data',jsonb_build_object('details',jsonb_build_array(jsonb_build_object('source_id',secret_note)))),
    '{"data":{"transcript":"private input"}}'::jsonb,'{"data":[]}'::jsonb,'{"title":22}'::jsonb,'{"due_at":"tomorrow"}'::jsonb
  )) loop
    perform pg_temp.must_fail(format('select public.save_record(%L,%L,gen_random_uuid())',centerp,'{"kind":"task","title":"Test"}'::jsonb||response),'22023');
  end loop;
  perform pg_temp.must_fail(format('select public.save_record(%L,%L,gen_random_uuid())',centerp,team_event||jsonb_build_object('calendar_id',personal_calendar)),'22023');
  response:=public.save_record(centerp,team_event,gen_random_uuid());
  assert response->>'status'='created';
  meeting:=(response#>>'{record,id}')::uuid;
  doc:=centerp||'/'||meeting||'/agenda.pdf';
  insert into storage.objects(bucket_id,name) values('documents',doc);
  update storage.objects set name=personal||'/renamed' where name=doc;
  assert not found,'object path changed across scopes';
  response:=public.save_record(centerp,team_event||'{"title":"  ekip   toplantısı  "}',gen_random_uuid());
  assert response->>'status'='duplicate' and (response#>>'{record,id}')::uuid=meeting;
  assert public.save_record(centerp,team_event||'{"title":"Another"}',gen_random_uuid())->>'status'='conflict';
  assert public.save_record(centerp,event,gen_random_uuid())->>'status'='conflict','cross-scope merged silently';
  assert public.save_record(personal,team_event,gen_random_uuid(),null,null,true)->>'status'='created','intentional cross-scope event';
  assert public.save_record(centerp,'{"title":"Güncellendi"}',gen_random_uuid(),meeting,1)->>'status'='updated';
  assert public.save_record(centerp,'{"title":"Yarış"}',gen_random_uuid(),meeting,1)->>'status'='stale';
  assert public.delete_record(centerp,meeting,1)->>'status'='stale';
  assert (select title='Güncellendi' and revision=2 from public.records where id=meeting);

  perform set_config('request.jwt.claim.sub',bob::text,true);
  assert (select count(*)=1 from storage.objects where name=doc);
  assert not exists(select from public.records where workspace_id=personal), 'team owner read member personal data';
  assert not exists(select from public.busy_intervals(centerp,'2030-01-01','2030-01-02'));
  task_id:=(public.save_record(centerp,jsonb_build_object('kind','task','title','Assigned','assignee_user_id',alice),gen_random_uuid())#>>'{record,id}')::uuid;
  perform set_config('request.jwt.claim.sub',alice::text,true);
  assert public.save_record(centerp,'{"status":"done"}',gen_random_uuid(),task_id,1)->>'status'='updated';
  perform pg_temp.must_fail(format('select public.delete_record(%L,%L,2)',centerp,task_id));
  perform public.set_calendar_sharing(centerp,'free_busy');
  perform set_config('request.jwt.claim.sub',bob::text,true);
  select to_jsonb(b) into visible_busy from public.busy_intervals(centerp,'2030-01-01','2030-01-02') b limit 1;
  assert visible_busy ?& array['starts_at','ends_at'] and visible_busy-array['starts_at','ends_at']='{}'::jsonb;
  response:=public.save_record(centerp,event||'{"title":"Call"}',gen_random_uuid());
  assert response='{"status":"conflict","record":null}'::jsonb,'private details leaked through conflict';
  token:=public.invite_member(centerp,'cem@example.test','viewer')->>'token';
  perform set_config('request.jwt.claim.sub',cem::text,true);
  assert not exists(select from public.busy_intervals(centerp,'2030-01-01','2030-01-02'));
  assert public.accept_invite(token)=centerp;
  assert exists(select from public.records where id=meeting) and exists(select from storage.objects where name=doc);
  perform pg_temp.must_fail(format('select public.save_record(%L,%L,gen_random_uuid())',centerp,team_event));
  perform pg_temp.must_fail(format('select public.delete_record(%L,%L,2)',centerp,meeting));
  perform pg_temp.must_fail(format('insert into storage.objects(bucket_id,name) values(''documents'',%L)',doc||'.copy'));
  delete from storage.objects where name=doc;
  assert not found;
  perform public.set_member_role(centerp,cem,'revoked');
  assert not exists(select from public.records where workspace_id=centerp);
  assert not exists(select from storage.objects where name=doc);
  assert exists(select from public.workspaces where id=other_team);

  perform set_config('request.jwt.claim.sub',bob::text,true);
  perform public.set_member_role(centerp,alice,'admin');
  perform set_config('request.jwt.claim.sub',alice::text,true);
  perform pg_temp.must_fail(format('select public.invite_member(%L,''cem@example.test'',''admin'')',centerp));
  perform pg_temp.must_fail(format('select public.set_member_role(%L,%L,''revoked'')',centerp,bob));
  token:=public.invite_member(centerp,'cem@example.test','member')->>'token';
  perform set_config('request.jwt.claim.sub',bob::text,true);
  perform public.set_member_role(centerp,alice,'revoked');
  assert not exists(select from public.busy_intervals(centerp,'2030-01-01','2030-01-02'));
  assert (select assignee_user_id is null and revision=3 from public.records where id=task_id);
  perform set_config('request.jwt.claim.sub',cem::text,true);
  perform pg_temp.must_fail(format('select public.accept_invite(%L)',token));
  perform set_config('request.jwt.claim.sub',alice::text,true);
  assert not exists(select from public.workspace_members where workspace_id=centerp);
  assert not exists(select from public.records where id=meeting);
  assert not exists(select from storage.objects where name=doc);
  assert exists(select from public.records where id=secret_note);
  perform pg_temp.must_fail(format('select public.save_record(%L,%L,gen_random_uuid(),%L,2)',centerp,'{"title":"revoked"}',meeting));

  perform set_config('request.jwt.claim.sub',bob::text,true);
  token:=public.invite_member(centerp,'cem@example.test','member')->>'token';
  perform set_config('request.jwt.claim.sub',cem::text,true);
  assert public.accept_invite(token)=centerp;
  perform pg_temp.must_fail(format('select public.save_record(%L,%L,gen_random_uuid(),%L,2)',centerp,'{"title":"Other author"}',meeting));
  perform set_config('request.jwt.claim.sub',bob::text,true);
  perform public.set_member_role(centerp,cem,'owner');
  assert (select owner_user_id=cem from public.workspaces where id=centerp);
  assert (select role='admin' from public.workspace_members where workspace_id=centerp and user_id=bob);
  assert exists(select from public.workspace_audit where workspace_id=centerp and entity_id=cem and action='role_owner');
  perform pg_temp.must_fail(format('select public.set_member_role(%L,%L,''owner'')',centerp,bob));

  response:=public.save_record(bob_home,'{"kind":"application","title":"Program"}',gen_random_uuid());
  assert response#>>'{record,status}'='drafting';
  app_id:=(response#>>'{record,id}')::uuid;
  assert public.save_record(bob_home,'{"status":"submitted"}',gen_random_uuid(),app_id,1)->>'status'='needs_confirmation';
  assert public.save_record(bob_home,'{"status":"accepted"}',gen_random_uuid(),app_id,1,null,null)->>'status'='needs_confirmation';
  assert (select status='drafting' and revision=1 and submitted_at is null from public.records where id=app_id);
  assert public.save_record(bob_home,'{"status":"submitted"}',gen_random_uuid(),app_id,1,false,true)->>'status'='updated';
  assert (select status='submitted' and revision=2 and submitted_at is not null from public.records where id=app_id);
  assert (select count(*)=2 from public.application_events where application_id=app_id);
  perform pg_temp.must_fail(format('select public.save_record(%L,%L,gen_random_uuid())',centerp,jsonb_build_object('title','Follow-up','kind','task','application_id',app_id)),'22023');
  assert public.delete_record(bob_home,app_id,2)->>'status'='deleted';
  assert not exists(select from public.application_events where application_id=app_id);
  invitation:=public.invite_member(centerp,'alice@example.test','member');
  perform set_config('test.expired_token',invitation->>'token',true);
end $$;

reset role;
update public.workspace_invites set expires_at=clock_timestamp()-interval '1 hour'
  where token_hash=sha256(convert_to(current_setting('test.expired_token'),'UTF8'));
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select pg_temp.must_fail(format('select public.accept_invite(%L)',current_setting('test.expired_token')));
rollback;
