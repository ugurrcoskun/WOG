create table public.ai_providers (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('openai','anthropic','gemini','openrouter')),
  model text not null check (length(model) between 1 and 100),
  encrypted_key text not null,
  monthly_limit integer not null check (monthly_limit between 1 and 1000),
  updated_at timestamptz not null default now(),
  primary key (user_id,provider)
);
create table public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  month date not null,
  attempts integer not null check (attempts > 0),
  primary key (user_id,provider,month)
);
create table public.ai_threads (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  title text not null check (length(title) between 1 and 180),
  created_at timestamptz not null default now(),
  primary key (user_id,id)
);
create table public.ai_turns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  thread_id uuid not null,
  provider text not null,
  model text not null,
  prompt text not null check (length(prompt) between 1 and 6000),
  reply text not null check (length(reply) between 1 and 24000),
  created_at timestamptz not null default now(),
  foreign key (user_id,thread_id) references public.ai_threads(user_id,id) on delete cascade
);
create index ai_turns_thread on public.ai_turns(user_id,thread_id,created_at desc);
create table public.daily_digests (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  content jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id,day)
);

alter table public.ai_providers enable row level security;
alter table public.ai_usage enable row level security;
alter table public.ai_threads enable row level security;
alter table public.ai_turns enable row level security;
alter table public.daily_digests enable row level security;
revoke all on public.ai_providers,public.ai_usage,public.ai_threads,public.ai_turns,public.daily_digests from public,anon,authenticated;
grant select, insert, update, delete on public.ai_providers, public.ai_usage to service_role;
grant select,insert,delete on public.ai_threads to authenticated;
grant select,insert on public.ai_turns to authenticated;
grant select on public.daily_digests to authenticated;
grant insert,select on public.daily_digests to service_role;
create policy threads_private on public.ai_threads for all to authenticated
  using (auth.uid()=user_id) with check (auth.uid()=user_id);
create policy turns_private on public.ai_turns for all to authenticated
  using (auth.uid()=user_id) with check (auth.uid()=user_id);
create policy digest_private on public.daily_digests for select to authenticated using (auth.uid()=user_id);

create function public.claim_ai_usage(p_user uuid, p_provider text) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  current_month date := date_trunc('month', now() at time zone 'UTC')::date;
  budget integer;
begin
  select monthly_limit into budget from public.ai_providers
    where user_id=p_user and provider=p_provider for update;
  if budget is null then return false; end if;
  insert into public.ai_usage (user_id, provider, month, attempts)
    values (p_user, p_provider, current_month, 1)
    on conflict (user_id,provider,month) do update set attempts = public.ai_usage.attempts + 1
    where public.ai_usage.attempts < budget;
  return found;
end;
$$;
revoke all on function public.claim_ai_usage(uuid,text) from public,anon,authenticated;
grant execute on function public.claim_ai_usage(uuid,text) to service_role;

create function public.refresh_daily_digests() returns integer
language plpgsql security definer set search_path = '' as $$
declare inserted int;
begin
  insert into public.daily_digests(user_id,day,content)
  select p.user_id, d.day, jsonb_build_object('records', coalesce((
    select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'title', r.title, 'at', coalesce(r.due_at,r.starts_at)))
    from (
      select id,kind,title,starts_at,due_at from public.records
      where workspace_id=w.id and (
        (kind='event' and (starts_at at time zone p.timezone)::date=d.day) or
        (kind in ('task','application') and status not in ('done','completed','accepted','rejected','archived','withdrawn')
          and (due_at at time zone p.timezone)::date<=d.day)
      ) order by coalesce(due_at,starts_at) limit 24
    ) r
  ), '[]'::jsonb))
  from public.profiles p
  join public.workspaces w on w.owner_user_id=p.user_id and w.type='personal' and w.archived_at is null
  cross join lateral (select (now() at time zone p.timezone)::date as day) d
  where p.preferences @> '{"daily_digest":true}'::jsonb
  on conflict do nothing;
  get diagnostics inserted=row_count;
  return inserted;
end;
$$;
revoke all on function public.refresh_daily_digests() from public,anon,authenticated;
grant execute on function public.refresh_daily_digests() to service_role;
