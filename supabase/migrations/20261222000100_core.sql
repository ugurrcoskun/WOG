-- All app writes go through narrowly granted functions. In particular, an authenticated
-- REST client has no direct write policy or table grant on membership or shared data.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
create extension if not exists pgcrypto with schema extensions;

create table public.profiles (
  user_id uuid primary key references auth.users on delete cascade,
  display_name text not null check (length(btrim(display_name)) between 1 and 100),
  timezone text not null default 'Europe/Istanbul',
  preferences jsonb not null default '{}' check (jsonb_typeof(preferences)='object' and octet_length(preferences::text)<=16384),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('personal','team')),
  name text not null check (length(btrim(name)) between 1 and 100),
  slug text not null unique default gen_random_uuid()::text,
  owner_user_id uuid not null references auth.users,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  check (type='team' or archived_at is null)
);
create unique index unique_personal on public.workspaces(owner_user_id) where type='personal';

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces,
  user_id uuid not null references auth.users,
  role text not null check (role in ('owner','admin','member','viewer')),
  state text not null default 'active' check (state in ('active','revoked')),
  joined_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key(workspace_id,user_id),
  check ((state='revoked')=(revoked_at is not null))
);
create unique index one_owner on public.workspace_members(workspace_id) where role='owner' and state='active';
create index active_memberships on public.workspace_members(user_id,workspace_id) where state='active';

create function private.check_membership() returns trigger
language plpgsql set search_path='' as $$
declare w public.workspaces;
begin
  select * into strict w from public.workspaces where id=new.workspace_id;
  if (w.type='personal' and (new.user_id<>w.owner_user_id or new.state<>'active'))
    or ((new.role='owner') <> (new.user_id=w.owner_user_id)) or (new.role='owner' and new.state<>'active')
  then raise exception 'invalid membership' using errcode='42501'; end if;
  return new;
end $$;
create trigger guard_membership before insert or update on public.workspace_members
  for each row execute function private.check_membership();

create table public.workspace_invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces,
  normalized_email text not null check (length(normalized_email)<=254 and normalized_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  role text not null check (role in ('admin','member','viewer')),
  token_hash bytea not null unique,
  invited_by uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '72 hours',
  accepted_at timestamptz,
  revoked_at timestamptz,
  foreign key(workspace_id,invited_by) references public.workspace_members,
  check (accepted_at is null or revoked_at is null)
);
create unique index one_open_invite on public.workspace_invites(workspace_id,normalized_email)
  where accepted_at is null and revoked_at is null;
create table public.calendars (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null unique references public.workspaces,
  name text not null,
  type text not null check (type in ('personal','team')),
  timezone text not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  foreign key(workspace_id,created_by) references public.workspace_members,
  unique(workspace_id,id)
);
create table public.workspace_audit (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces,
  actor_user_id uuid not null,
  action text not null,
  entity_kind text not null,
  entity_id uuid not null,
  created_at timestamptz not null default now(),
  foreign key(workspace_id,actor_user_id) references public.workspace_members
);
create index audit_by_workspace on public.workspace_audit(workspace_id,created_at desc);

create table public.calendar_sharing_preferences (
  workspace_id uuid not null,
  owner_user_id uuid not null,
  visibility text not null check (visibility in ('none','free_busy')),
  updated_at timestamptz not null default now(),
  primary key(workspace_id,owner_user_id),
  foreign key(workspace_id,owner_user_id) references public.workspace_members
);

create table public.records (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces,
  created_by uuid not null,
  kind text not null check(kind in ('event','task','note','capture','project','application','opportunity')),
  title text not null check(length(btrim(title)) between 1 and 500),
  body text not null default '' check (length(body)<=100000),
  status text not null check(length(status) between 1 and 64),
  starts_at timestamptz,
  ends_at timestamptz,
  due_at timestamptz check (isfinite(due_at)),
  timezone text not null default 'Europe/Istanbul',
  url text check (url ~* '^https?://[^[:space:]]+$' and length(url)<=4096),
  calendar_id uuid,
  project_id uuid,
  application_id uuid,
  opportunity_id uuid,
  assignee_user_id uuid,
  submitted_at timestamptz,
  data jsonb not null default '{}' check (jsonb_typeof(data)='object' and octet_length(data::text)<=65536),
  revision integer not null default 1 check (revision>0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id,id),
  foreign key(workspace_id,created_by) references public.workspace_members,
  foreign key(workspace_id,assignee_user_id) references public.workspace_members,
  foreign key(workspace_id,calendar_id) references public.calendars(workspace_id,id),
  foreign key(workspace_id,project_id) references public.records(workspace_id,id),
  foreign key(workspace_id,application_id) references public.records(workspace_id,id),
  foreign key(workspace_id,opportunity_id) references public.records(workspace_id,id),
  check (assignee_user_id is null or kind='task'),
  check (application_id is null or kind='task'),
  check (opportunity_id is null or kind='application'),
  check (project_id is null or kind<>'project'),
  check (kind!='application' or status in ('discovered','researching','drafting','ready','submitted',
    'awaiting_response','interview','accepted','rejected','withdrawn','archived','unknown')),
  check (kind<>'application' or status<>'submitted' or submitted_at is not null),
  check (case when kind='event' then calendar_id is not null and starts_at is not null and ends_at is not null
      and isfinite(starts_at) and isfinite(ends_at) and ends_at>starts_at
    else calendar_id is null and starts_at is null and ends_at is null end)
);
create index records_by_workspace on public.records(workspace_id,kind,updated_at desc);
create index records_by_calendar on public.records(workspace_id,starts_at,ends_at) where kind='event';
create index records_by_assignee on public.records(workspace_id,assignee_user_id) where assignee_user_id is not null;
create index records_by_due on public.records(workspace_id,due_at) where due_at is not null;
create index records_fts on public.records using gin(to_tsvector('simple',title||' '||body));

create table public.application_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  application_id uuid not null,
  actor_user_id uuid not null,
  old_status text,
  new_status text not null,
  event_at timestamptz not null default now(),
  foreign key(workspace_id,application_id) references public.records(workspace_id,id) on delete cascade,
  foreign key(workspace_id,actor_user_id) references public.workspace_members
);
create index application_history on public.application_events(workspace_id,application_id,event_at);

-- No request text stored. A tombstone survives deletes so stale retries cannot recreate data.
create table private.record_requests (
  actor_id uuid not null references auth.users,
  workspace_id uuid not null references public.workspaces,
  request_id uuid not null,
  fingerprint bytea not null,
  record_id uuid not null,
  revision integer not null,
  result text not null,
  created_at timestamptz not null default now(),
  primary key(workspace_id,actor_id,request_id)
);
alter table private.record_requests enable row level security;
revoke all on private.record_requests from public, anon, authenticated;

create function private.workspace_role(p_workspace_id uuid) returns text
language sql stable security definer set search_path='' as $$
  select m.role from public.workspace_members m join public.workspaces w on w.id=m.workspace_id
    where m.workspace_id=p_workspace_id and m.user_id=auth.uid() and m.state='active' and w.archived_at is null
$$;

-- Serialize changes against invitations, writes, role changes and revocation. Never
-- trust a role in a JWT or a previously loaded UI. All functions use the same lock order.
create function private.lock_workspace(p_workspace_id uuid, team_only boolean default false) returns text
language plpgsql security definer set search_path='' as $$
declare actor_role text;
begin
  if private.workspace_role(p_workspace_id) is not null then
    perform 1 from public.workspaces where id=p_workspace_id and (not team_only or type='team') for update;
    if found then actor_role := private.workspace_role(p_workspace_id); end if;
  end if;
  if actor_role is null then raise exception 'forbidden' using errcode='42501'; end if;
  return actor_role;
end $$;

alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invites enable row level security;
alter table public.calendars enable row level security;
alter table public.records enable row level security;
alter table public.application_events enable row level security;
alter table public.workspace_audit enable row level security;
alter table public.calendar_sharing_preferences enable row level security;

revoke all on public.profiles, public.workspaces, public.workspace_members, public.workspace_invites,
  public.calendars, public.records, public.application_events, public.workspace_audit, public.calendar_sharing_preferences
  from public, anon, authenticated;
grant select on public.profiles, public.workspaces, public.workspace_members, public.calendars,
  public.records, public.application_events, public.workspace_audit, public.calendar_sharing_preferences to authenticated;
grant select (id,workspace_id,normalized_email,role,invited_by,created_at,expires_at,accepted_at,revoked_at)
  on public.workspace_invites to authenticated;

create policy own_profile on public.profiles for select to authenticated using (user_id=(select auth.uid()));
create policy my_workspaces on public.workspaces for select to authenticated using (private.workspace_role(id) is not null);
create policy my_memberships on public.workspace_members for select to authenticated
  using (state='active' and private.workspace_role(workspace_id) is not null);
create policy manage_invites on public.workspace_invites for select to authenticated
  using (private.workspace_role(workspace_id) in ('owner','admin'));
create policy my_calendars on public.calendars for select to authenticated using (private.workspace_role(workspace_id) is not null);
create policy my_records on public.records for select to authenticated using (private.workspace_role(workspace_id) is not null);
create policy my_history on public.application_events for select to authenticated using (private.workspace_role(workspace_id) is not null);
create policy manage_audit on public.workspace_audit for select to authenticated using (private.workspace_role(workspace_id) in ('owner','admin'));
create policy own_sharing on public.calendar_sharing_preferences for select to authenticated
  using (owner_user_id=(select auth.uid()) and private.workspace_role(workspace_id) is not null);

create function private.provision_user(actor uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare wid uuid;
begin
  if not exists(select from auth.users where id=actor and email_confirmed_at is not null and email is not null)
    then raise exception 'verified email required' using errcode='42501'; end if;
  insert into public.profiles(user_id,display_name) values(actor,'Üye '||left(actor::text,6)) on conflict do nothing;
  insert into public.workspaces(type,name,owner_user_id) values('personal','Kişisel',actor)
    on conflict do nothing returning id into wid;
  if wid is not null then
    insert into public.workspace_members(workspace_id,user_id,role) values(wid,actor,'owner');
    insert into public.calendars(workspace_id,name,type,timezone,created_by)
      values(wid,'Kişisel','personal','Europe/Istanbul',actor);
  else
    select id into strict wid from public.workspaces where owner_user_id=actor and type='personal';
  end if;
  return wid;
end $$;

create function private.after_verification() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.email_confirmed_at is not null and new.email is not null then perform private.provision_user(new.id); end if;
  return new;
end $$;
create trigger wog_verified_user after insert or update of email_confirmed_at on auth.users
  for each row execute function private.after_verification();

create function public.ensure_personal_workspace() returns uuid
language sql security definer set search_path='' as $$ select private.provision_user(auth.uid()) $$;

create function public.update_profile(p_display_name text,p_timezone text,p_preferences jsonb)
returns public.profiles language plpgsql security definer set search_path='' as $$
declare result public.profiles;
begin
  if not exists(select from pg_timezone_names where name=p_timezone)
    then raise exception 'invalid timezone' using errcode='22023'; end if;
  update public.profiles set display_name=btrim(p_display_name), timezone=p_timezone, preferences=p_preferences,
    updated_at=now() where user_id=auth.uid() returning * into result;
  if not found then raise exception 'forbidden' using errcode='42501'; end if;
  update public.calendars set timezone=p_timezone where type='personal' and created_by=auth.uid();
  return result;
end $$;

create function public.create_team(p_name text) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); wid uuid; tz text;
begin
  select timezone into tz from public.profiles where user_id=actor;
  if not found then raise exception 'forbidden' using errcode='42501'; end if;
  insert into public.workspaces(type,name,owner_user_id) values('team',btrim(p_name),actor) returning id into wid;
  insert into public.workspace_members(workspace_id,user_id,role) values(wid,actor,'owner');
  insert into public.calendars(workspace_id,name,type,timezone,created_by) values(wid,btrim(p_name),'team',tz,actor);
  insert into public.workspace_audit(workspace_id,actor_user_id,action,entity_kind,entity_id)
    values(wid,actor,'created','team',wid);
  return wid;
end $$;

create function public.team_members(p_workspace_id uuid)
returns table(user_id uuid,role text,display_name text)
language sql stable security definer set search_path='' as $$
  select m.user_id,m.role,p.display_name from public.workspace_members m join public.profiles p using(user_id)
   where m.workspace_id=p_workspace_id and m.state='active' and private.workspace_role(p_workspace_id) is not null
   order by p.display_name,m.user_id
$$;

create function public.invite_member(p_workspace_id uuid,p_email text,p_role text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor_role text:=private.lock_workspace(p_workspace_id,true);
  email_key text:=lower(btrim(p_email));
  secret text:=encode(extensions.gen_random_bytes(32),'hex');
  invitation public.workspace_invites;
begin
  if actor_role not in ('owner','admin') or p_role is null or p_role not in ('admin','member','viewer')
     or (p_role='admin' and actor_role<>'owner')
    then raise exception 'forbidden' using errcode='42501'; end if;
  if email_key is null or exists(select from public.workspace_members m join auth.users u on u.id=m.user_id
     where m.workspace_id=p_workspace_id and m.state='active' and lower(u.email)=email_key)
    then raise exception 'invalid invite' using errcode='22023'; end if;
  -- A replacement invitation invalidates the previous token. An admin cannot override an owner-issued admin invitation.
  if actor_role='admin' and exists(select from public.workspace_invites where workspace_id=p_workspace_id
     and normalized_email=email_key and role='admin' and accepted_at is null and revoked_at is null and expires_at>now())
    then raise exception 'forbidden' using errcode='42501'; end if;
  update public.workspace_invites set revoked_at=now() where workspace_id=p_workspace_id
     and normalized_email=email_key and accepted_at is null and revoked_at is null;
  insert into public.workspace_invites(workspace_id,normalized_email,role,token_hash,invited_by)
    values(p_workspace_id,email_key,p_role,sha256(convert_to(secret,'UTF8')),auth.uid()) returning * into invitation;
  insert into public.workspace_audit(workspace_id,actor_user_id,action,entity_kind,entity_id)
    values(p_workspace_id,auth.uid(),'invited','invite',invitation.id);
  return jsonb_build_object('id',invitation.id,'token',secret,'expires_at',invitation.expires_at);
end $$;

create function public.accept_invite(p_token text) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  invitation public.workspace_invites;
  wid uuid;
  digest_value bytea:=sha256(convert_to(p_token,'UTF8'));
begin
  select workspace_id into wid from public.workspace_invites where token_hash=digest_value;
  perform 1 from public.workspaces where id=wid and type='team' and archived_at is null for update;
  if not found then raise exception 'invalid invite' using errcode='42501'; end if;
  select i.* into invitation from public.workspace_invites i
    join auth.users u on u.id=actor and lower(u.email)=i.normalized_email and u.email_confirmed_at is not null
    join public.workspace_members m on m.workspace_id=i.workspace_id and m.user_id=i.invited_by and m.state='active'
    where i.token_hash=digest_value and i.workspace_id=wid and i.accepted_at is null and i.revoked_at is null
      and i.expires_at>clock_timestamp() and (m.role='owner' or (m.role='admin' and i.role<>'admin'))
    for update of i;
  if not found or private.workspace_role(wid) is not null
    then raise exception 'invalid invite' using errcode='42501'; end if;
  insert into public.workspace_members(workspace_id,user_id,role) values(wid,actor,invitation.role)
    on conflict(workspace_id,user_id) do update set role=excluded.role,state='active',joined_at=now(),revoked_at=null;
  update public.workspace_invites set accepted_at=now() where id=invitation.id;
  insert into public.workspace_audit(workspace_id,actor_user_id,action,entity_kind,entity_id)
    values(wid,actor,'accepted','invite',invitation.id);
  return wid;
end $$;

create function public.revoke_invite(p_invite_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare invitation public.workspace_invites; actor_role text;
begin
  select * into invitation from public.workspace_invites where id=p_invite_id;
  actor_role:=private.lock_workspace(invitation.workspace_id,true);
  if actor_role not in ('owner','admin') or (invitation.role='admin' and actor_role<>'owner')
    then raise exception 'forbidden' using errcode='42501'; end if;
  update public.workspace_invites set revoked_at=now() where id=p_invite_id and accepted_at is null and revoked_at is null;
  if not found then raise exception 'inactive invite' using errcode='22023'; end if;
  insert into public.workspace_audit(workspace_id,actor_user_id,action,entity_kind,entity_id)
    values(invitation.workspace_id,auth.uid(),'revoked','invite',p_invite_id);
end $$;

create function public.set_member_role(p_workspace_id uuid,p_user_id uuid,p_role text) returns void
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  actor_role text:=private.lock_workspace(p_workspace_id,true);
  target_role text;
begin
  select role into target_role from public.workspace_members where workspace_id=p_workspace_id
    and user_id=p_user_id and state='active';
  if target_role is null or target_role='owner' or p_role is null or p_role not in ('owner','admin','member','viewer','revoked')
    or not (actor_role='owner' or (actor=p_user_id and p_role='revoked') or
       (actor_role='admin' and target_role in ('member','viewer') and p_role in ('member','viewer','revoked')))
    then raise exception 'forbidden' using errcode='42501'; end if;
  if p_role='owner' then
    update public.workspaces set owner_user_id=p_user_id where id=p_workspace_id;
    update public.workspace_members set role='admin' where workspace_id=p_workspace_id and user_id=actor;
    update public.workspace_invites set revoked_at=now() where workspace_id=p_workspace_id and invited_by=actor
       and role='admin' and revoked_at is null and accepted_at is null;
  end if;
  if p_role='revoked' then
    update public.workspace_members set state='revoked',revoked_at=now() where workspace_id=p_workspace_id and user_id=p_user_id;
    delete from public.calendar_sharing_preferences where workspace_id=p_workspace_id and owner_user_id=p_user_id;
    update public.records set assignee_user_id=null,revision=revision+1,updated_at=now()
      where workspace_id=p_workspace_id and assignee_user_id=p_user_id;
  else
    update public.workspace_members set role=p_role where workspace_id=p_workspace_id and user_id=p_user_id;
  end if;
  if p_role not in ('admin','owner') then
    update public.workspace_invites set revoked_at=now()
      where workspace_id=p_workspace_id and invited_by=p_user_id and revoked_at is null and accepted_at is null;
  end if;
  insert into public.workspace_audit(workspace_id,actor_user_id,action,entity_kind,entity_id)
    values(p_workspace_id,actor,'role_'||p_role,'member',p_user_id);
end $$;

create function public.set_calendar_sharing(p_workspace_id uuid,p_visibility text) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform private.lock_workspace(p_workspace_id,true);
  insert into public.calendar_sharing_preferences(workspace_id,owner_user_id,visibility)
    values(p_workspace_id,auth.uid(),p_visibility)
    on conflict(workspace_id,owner_user_id) do update set visibility=excluded.visibility,updated_at=now();
end $$;

-- Aggregate all opted-in team members, without returning who is busy or where.
create function public.busy_intervals(p_workspace_id uuid,p_from timestamptz,p_to timestamptz)
returns table(starts_at timestamptz,ends_at timestamptz)
language sql stable security definer set search_path='' as $$
  select distinct greatest(r.starts_at,p_from),least(r.ends_at,p_to)
  from public.calendar_sharing_preferences s
  join public.workspace_members m on m.workspace_id=s.workspace_id and m.user_id=s.owner_user_id
  join public.workspaces w on w.owner_user_id=s.owner_user_id and w.type='personal'
  join public.records r on r.workspace_id=w.id and r.kind='event'
  where s.workspace_id=p_workspace_id and private.workspace_role(p_workspace_id) is not null
    and s.visibility='free_busy' and m.state='active' and s.owner_user_id<>auth.uid()
    and r.status not in ('cancelled','canceled','archived') and p_from<p_to and p_to<=p_from+interval '31 days'
    and r.starts_at<p_to and r.ends_at>p_from order by 1,2
$$;

-- Metadata is presentation data, never a relationship or a source of permissions.
-- Dedicated typed columns carry relationships. Reject implicit IDs and privileged
-- material at every nesting level, including arrays of objects.
create function private.valid_metadata(payload jsonb,shared boolean,depth integer default 0) returns boolean
language plpgsql immutable set search_path='' as $$
declare k text; v jsonb;
begin
  if depth>12 then return false; end if;
  if jsonb_typeof(payload)='object' then
    for k,v in select * from jsonb_each(payload) loop
      if k ~* '(^|_)(id|ids|created_by|token|secret|password|api_key|storage_path)$'
         or k ~ '(Id|Ids|ID|IDs)$'
         or (shared and k ~* '(transcript|raw[_-]?(prompt|text|chat|audio|message)|source[_-]?(thread|message|link|chat)|memory|archive|conversation|private)')
         or not private.valid_metadata(v,shared,depth+1)
        then return false; end if;
    end loop;
  elsif jsonb_typeof(payload)='array' then
    for v in select * from jsonb_array_elements(payload) loop
      if not private.valid_metadata(v,shared,depth+1) then return false; end if;
    end loop;
  end if;
  return true;
end $$;

create function private.event_key(event_title text) returns text
language sql immutable set search_path='' as $$
  select lower(translate(btrim(regexp_replace(event_title,'[[:space:]]+',' ','g')),'IİÇĞÖŞÜ','ıiçğöşü'))
$$;

create function private.can_edit(item public.records,actor_role text) returns boolean
language sql stable set search_path='' as $$
  select coalesce(actor_role in ('owner','admin') or (actor_role='member' and
    (item.created_by=auth.uid() or (item.kind='task' and item.assignee_user_id=auth.uid()))),false)
$$;

create function public.save_record(
  p_workspace_id uuid, p_record jsonb, p_request_id uuid,
  p_record_id uuid default null, p_revision integer default null,
  p_allow_conflict boolean default false, p_confirm_submitted boolean default false
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor_role text:=private.lock_workspace(p_workspace_id);
  actor uuid:=auth.uid();
  prev public.records;
  item public.records;
  duplicate_item public.records;
  receipt private.record_requests;
  fingerprint_value bytea;
  result_status text;
  shared boolean;
  field_key text;
  field_value jsonb;
  post_submission constant text[]:=array['submitted','awaiting_response','interview','accepted','rejected'];
begin
  if actor_role='viewer' then raise exception 'forbidden' using errcode='42501'; end if;
  if p_request_id is null or jsonb_typeof(p_record) is distinct from 'object'
    or p_record='{}'::jsonb or octet_length(p_record::text)>200000
    or (p_record_id is null and p_revision is not null)
    then raise exception 'invalid record' using errcode='22023'; end if;
  fingerprint_value:=sha256(convert_to(jsonb_build_array(p_record,p_record_id,p_revision)::text,'UTF8'));
  select * into receipt from private.record_requests
   where workspace_id=p_workspace_id and actor_id=actor and request_id=p_request_id;
  if found then
    if receipt.fingerprint<>fingerprint_value then raise exception 'request id reused' using errcode='22023'; end if;
    select * into item from public.records where workspace_id=p_workspace_id and id=receipt.record_id and revision=receipt.revision;
    if not found then return jsonb_build_object('status','stale','record',null); end if;
    return jsonb_build_object('status',receipt.result,'record',item,'replayed',true);
  end if;
  if p_record_id is not null then
    select * into prev from public.records where workspace_id=p_workspace_id and id=p_record_id for update;
    if not found or not private.can_edit(prev,actor_role) then raise exception 'forbidden' using errcode='42501'; end if;
    if prev.revision is distinct from p_revision then return jsonb_build_object('status','stale','record',null); end if;
    item:=prev;
  else
    item.id:=gen_random_uuid();
    item.workspace_id:=p_workspace_id;
    item.created_by:=actor;
    item.revision:=0;
    item.body:='';
    item.data:='{}';
    item.status:=case when p_record->>'kind'='application' then 'drafting' else 'active' end;
    item.timezone:=(select timezone from public.profiles where user_id=actor);
    item.created_at:=now();
  end if;
  select type='team' into shared from public.workspaces where id=p_workspace_id;
  for field_key,field_value in select * from jsonb_each(p_record) loop
    if field_key='data' then
      if jsonb_typeof(field_value)<>'object' or octet_length(field_value::text)>65536 or not private.valid_metadata(field_value,shared)
        then raise exception 'invalid metadata' using errcode='22023'; end if;
    elsif field_key in ('kind','title','body','status','timezone') then
      if jsonb_typeof(field_value)<>'string' then raise exception 'invalid string' using errcode='22023'; end if;
    elsif field_key in ('starts_at','ends_at','due_at','url','calendar_id','project_id','assignee_user_id','application_id','opportunity_id') then
      if jsonb_typeof(field_value) not in ('string','null') or
        (field_key in ('starts_at','ends_at','due_at') and p_record->>field_key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2}([.][0-9]+)?)?(Z|[+-][0-9]{2}:[0-9]{2})$')
        then raise exception 'invalid field' using errcode='22023'; end if;
    else raise exception 'invalid field' using errcode='22023';
    end if;
  end loop;
  item:=jsonb_populate_record(item,p_record);
  item.title:=btrim(item.title);
  item.revision:=item.revision+1;
  item.updated_at:=now();
  if item.kind is null or item.title is null or item.title='' or (prev.id is not null and item.kind<>prev.kind)
    or not exists(select from pg_timezone_names where name=item.timezone)
    then raise exception 'invalid record' using errcode='22023'; end if;

  if (item.project_id is not null and not exists(select from public.records where workspace_id=p_workspace_id and id=item.project_id and kind='project'))
    or (item.application_id is not null and not exists(select from public.records where workspace_id=p_workspace_id and id=item.application_id and kind='application'))
    or (item.opportunity_id is not null and not exists(select from public.records where workspace_id=p_workspace_id and id=item.opportunity_id and kind='opportunity'))
    or (item.assignee_user_id is not null and not exists(select from public.workspace_members where workspace_id=p_workspace_id and user_id=item.assignee_user_id and state='active'))
    then raise exception 'invalid scoped reference' using errcode='22023'; end if;

  if item.kind='application' and item.status=any(post_submission) and not coalesce(prev.status=any(post_submission),false) then
    if p_confirm_submitted is not true then return jsonb_build_object('status','needs_confirmation','record',null); end if;
    item.submitted_at:=now();
  end if;
  if item.kind='event' then
    if item.starts_at is null or item.ends_at is null or item.ends_at<=item.starts_at or item.ends_at>item.starts_at+interval '31 days'
      then raise exception 'invalid event interval' using errcode='22023'; end if;
    if item.calendar_id is null then
      select id into strict item.calendar_id from public.calendars where workspace_id=p_workspace_id;
    elsif not exists(select from public.calendars where workspace_id=p_workspace_id and id=item.calendar_id)
      then raise exception 'invalid calendar' using errcode='22023'; end if;

    -- Small pilot: one transaction-level lock makes the visible cross-calendar preflight
    -- and write atomic even when simultaneous requests target different workspaces.
    perform pg_advisory_xact_lock(171118,1);
    select * into duplicate_item from public.records r where r.workspace_id=p_workspace_id
      and r.calendar_id=item.calendar_id and r.id<>item.id and r.kind='event' and r.starts_at=item.starts_at
      and r.ends_at=item.ends_at and r.project_id is not distinct from item.project_id
      and private.event_key(r.title)=private.event_key(item.title)
      and r.status not in ('cancelled','canceled','archived') limit 1;
    if found then
      item:=duplicate_item;
      result_status:='duplicate';
    elsif p_allow_conflict is not true and item.status not in ('cancelled','canceled','archived')
      and (prev.id is null or item.starts_at<>prev.starts_at or item.ends_at<>prev.ends_at or prev.status in ('cancelled','canceled','archived'))
      and (exists(select from public.records r where r.kind='event' and r.id<>item.id
        and r.status not in ('cancelled','canceled','archived') and r.starts_at<item.ends_at and r.ends_at>item.starts_at
        and private.workspace_role(r.workspace_id) is not null)
        or exists(select from public.busy_intervals(p_workspace_id,item.starts_at,item.ends_at)))
      then return jsonb_build_object('status','conflict','record',null);
    end if;
  end if;
  if result_status is null then
    if prev.id is null then
      insert into public.records select item.*;
      result_status:='created';
    else
      update public.records set title=item.title,body=item.body,status=item.status,
        starts_at=item.starts_at,ends_at=item.ends_at,due_at=item.due_at,timezone=item.timezone,url=item.url,
        project_id=item.project_id,application_id=item.application_id,opportunity_id=item.opportunity_id,
        assignee_user_id=item.assignee_user_id,submitted_at=item.submitted_at,data=item.data,
        revision=item.revision,updated_at=item.updated_at where id=item.id and workspace_id=p_workspace_id;
      result_status:='updated';
    end if;
    if item.kind='application' and prev.status is distinct from item.status then
      insert into public.application_events(workspace_id,application_id,actor_user_id,old_status,new_status)
        values(p_workspace_id,item.id,actor,prev.status,item.status);
    end if;
    insert into public.workspace_audit(workspace_id,actor_user_id,action,entity_kind,entity_id)
      values(p_workspace_id,actor,result_status,item.kind,item.id);
  end if;
  insert into private.record_requests(actor_id,workspace_id,request_id,fingerprint,record_id,revision,result)
    values(actor,p_workspace_id,p_request_id,fingerprint_value,item.id,item.revision,result_status);
  return jsonb_build_object('status',result_status,'record',item);
end $$;

create function public.delete_record(p_workspace_id uuid,p_record_id uuid,p_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_role text:=private.lock_workspace(p_workspace_id); item public.records;
begin
  select * into item from public.records where workspace_id=p_workspace_id and id=p_record_id for update;
  if not found or not (actor_role in ('owner','admin') or (actor_role='member' and item.created_by=auth.uid()))
    then raise exception 'forbidden' using errcode='42501'; end if;
  if item.revision is distinct from p_revision then return jsonb_build_object('status','stale'); end if;
  if exists(select from storage.objects where bucket_id='documents' and name like (p_workspace_id::text||'/'||p_record_id::text||'/%'))
    then raise exception 'remove attachments first' using errcode='23503'; end if;
  delete from public.records where workspace_id=p_workspace_id and id=item.id;
  insert into public.workspace_audit(workspace_id,actor_user_id,action,entity_kind,entity_id)
    values(p_workspace_id,auth.uid(),'deleted',item.kind,item.id);
  return jsonb_build_object('status','deleted');
end $$;

-- Each shared file belongs to one actual record, not just a guessable tenant prefix.
-- Immutable object keys prevent UPDATE from moving a file to a different scope.
insert into storage.buckets(id,name,public,file_size_limit)
  values('personal','personal',false,52428800), ('documents','documents',false,52428800);
create function private.allowed_object(bucket text,object_name text,writing boolean)
returns boolean language plpgsql volatile security definer set search_path='' as $$
declare parts text[]:=string_to_array(object_name,'/'); item public.records; actor_role text;
begin
  if auth.uid() is null or object_name is null or length(object_name)>1024
    or parts && array['','.','..'] or object_name ~ '[[:cntrl:]]' or position(chr(92) in object_name)>0 then return false; end if;
  if bucket='personal' then
    return cardinality(parts)>=2 and parts[1]=auth.uid()::text and exists(select from public.profiles where user_id=auth.uid());
  end if;
  if bucket<>'documents' or cardinality(parts)<3 then return false; end if;
  select * into item from public.records where workspace_id::text=parts[1] and id::text=parts[2];
  if not found then return false; end if;
  if writing then
    -- Serialize object mutations with membership changes and record deletion.
    -- Do not turn an inaccessible record into an existence oracle.
    if private.workspace_role(item.workspace_id) is null then return false; end if;
    actor_role:=private.lock_workspace(item.workspace_id);
    select r.* into item from public.records r where r.id=item.id and r.workspace_id=item.workspace_id;
    return found and private.can_edit(item,actor_role);
  end if;
  return private.workspace_role(item.workspace_id) is not null;
end $$;
create policy wog_object_read on storage.objects for select to authenticated
  using (private.allowed_object(bucket_id,name,false));
create policy wog_object_write on storage.objects for insert to authenticated
  with check (private.allowed_object(bucket_id,name,true));
create policy wog_object_remove on storage.objects for delete to authenticated
  using (private.allowed_object(bucket_id,name,true));

-- Supabase projects may have additional default grants beyond PostgreSQL's PUBLIC.
-- Revoke both before allowlisting. No privileges on unrelated public functions change.
revoke all on function private.provision_user(uuid),private.after_verification(),private.workspace_role(uuid),
  private.lock_workspace(uuid,boolean),private.check_membership(),private.can_edit(public.records,text),
  private.valid_metadata(jsonb,boolean,integer),private.event_key(text),private.allowed_object(text,text,boolean)
  from public, anon, authenticated;
grant execute on function private.workspace_role(uuid),private.allowed_object(text,text,boolean) to authenticated;
revoke all on function public.ensure_personal_workspace(),public.create_team(text),public.update_profile(text,text,jsonb),
  public.team_members(uuid),public.invite_member(uuid,text,text),public.accept_invite(text),public.revoke_invite(uuid),
  public.set_member_role(uuid,uuid,text),public.set_calendar_sharing(uuid,text),public.busy_intervals(uuid,timestamptz,timestamptz),
  public.save_record(uuid,jsonb,uuid,uuid,integer,boolean,boolean),public.delete_record(uuid,uuid,integer)
  from public,anon,authenticated;
grant execute on function public.ensure_personal_workspace(),public.create_team(text),public.update_profile(text,text,jsonb),
  public.team_members(uuid),public.invite_member(uuid,text,text),public.accept_invite(text),public.revoke_invite(uuid),
  public.set_member_role(uuid,uuid,text),public.set_calendar_sharing(uuid,text),public.busy_intervals(uuid,timestamptz,timestamptz),
  public.save_record(uuid,jsonb,uuid,uuid,integer,boolean,boolean),public.delete_record(uuid,uuid,integer)
  to authenticated;
