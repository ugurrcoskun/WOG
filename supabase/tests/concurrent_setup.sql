-- The shell runner coordinates two real database connections after this transaction.
begin;
insert into auth.users(id,email,email_confirmed_at) values
  ('10000000-0000-4000-8000-000000000001','race-a@example.test',now()),
  ('10000000-0000-4000-8000-000000000002','race-b@example.test',now());
set local role authenticated;
set local "request.jwt.claim.sub"='10000000-0000-4000-8000-000000000001';
select public.create_team('Race') as wid \gset
select public.invite_member(:'wid','race-b@example.test','member')->>'token' as invitation \gset
set local "request.jwt.claim.sub"='10000000-0000-4000-8000-000000000002';
select public.accept_invite(:'invitation') as accepted \gset
set local "request.jwt.claim.sub"='10000000-0000-4000-8000-000000000001';
select public.set_member_role(:'wid','10000000-0000-4000-8000-000000000002','admin');
commit;
