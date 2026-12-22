create table public.archive_imports (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('chatgpt', 'claude', 'gemini', 'generic')),
  account text not null check (length(account) between 1 and 80),
  filename text not null check (length(filename) between 1 and 200),
  source_hash text not null check (source_hash ~ '^[0-9a-f]{64}$'),
  raw_path text,
  status text not null default 'staging' check (status in ('staging', 'ready', 'processing', 'complete', 'cancelled')),
  total int not null check (total between 1 and 2000),
  processed int not null default 0 check (processed between 0 and total),
  imported int not null default 0 check (imported >= 0),
  duplicates int not null default 0 check (duplicates >= 0),
  conflicts int not null default 0 check (conflicts >= 0),
  warnings text[] not null default '{}' check (cardinality(warnings) <= 25),
  created_at timestamptz not null default now(),
  unique (user_id, id),
  check (imported + duplicates + conflicts = processed),
  check (raw_path is null or raw_path = (user_id::text || '/archive/' || id::text || '/source'))
);

create index archive_imports_owner on public.archive_imports (user_id, created_at desc);

create table public.archive_threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  batch_id uuid not null,
  provider text not null check (provider in ('chatgpt', 'claude', 'gemini', 'generic')),
  account text not null,
  identity text not null check (identity ~ '^[0-9a-f]{64}$'),
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  title text not null check (length(title) between 1 and 250),
  date timestamptz,
  content jsonb not null,
  search_text text not null,
  conflict_with uuid,
  review text check (review in ('kept', 'archived')),
  created_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, provider, account, identity, fingerprint),
  foreign key (user_id, batch_id) references public.archive_imports(user_id, id) on delete cascade,
  foreign key (user_id, conflict_with) references public.archive_threads(user_id, id) on delete set null (conflict_with),
  check (jsonb_typeof(content->'messages') is not distinct from 'array')
);

create index archive_threads_owner on public.archive_threads (user_id, created_at desc);
create index archive_threads_owner_provider on public.archive_threads (user_id, provider, account);
create index archive_conflict_ref on public.archive_threads (user_id, conflict_with) where conflict_with is not null;

create table public.archive_staged_threads (
  user_id uuid not null,
  batch_id uuid not null,
  position int not null check (position between 0 and 1999),
  content jsonb not null,
  primary key (user_id, batch_id, position),
  foreign key (user_id, batch_id) references public.archive_imports(user_id, id) on delete cascade,
  check (jsonb_typeof(content->'messages') is not distinct from 'array')
);

create table public.memory_facts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('profile', 'preference', 'goal', 'project', 'experience', 'other')),
  fact_key text not null check (length(btrim(fact_key)) between 1 and 100),
  value text not null check (length(btrim(value)) between 1 and 4000),
  status text not null check (status in ('confirmed', 'suggested', 'hidden')),
  sensitivity text not null check (sensitivity in ('normal', 'sensitive')),
  source_thread_id uuid,
  source_message_position int check (source_message_position >= 0),
  source_excerpt text,
  revision int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, source_thread_id) references public.archive_threads(user_id, id) on delete set null (source_thread_id)
);

create unique index memory_key_owner on public.memory_facts (user_id, category, lower(fact_key));
create index memory_facts_owner on public.memory_facts (user_id, updated_at desc);
create index memory_fact_source on public.memory_facts (user_id, source_thread_id) where source_thread_id is not null;

alter table public.archive_imports enable row level security;
alter table public.archive_threads enable row level security;
alter table public.archive_staged_threads enable row level security;
alter table public.memory_facts enable row level security;

revoke all on public.archive_imports, public.archive_threads, public.archive_staged_threads, public.memory_facts from anon, authenticated;
grant select, delete on public.archive_imports to authenticated;
grant insert (id, user_id, provider, account, filename, source_hash, raw_path, total, warnings) on public.archive_imports to authenticated;
grant select on public.archive_threads to authenticated;
grant update (review) on public.archive_threads to authenticated;
grant select, insert, update, delete on public.memory_facts to authenticated;

create policy archive_imports_self on public.archive_imports for select to authenticated using (user_id = auth.uid());
create policy archive_imports_create_self on public.archive_imports for insert to authenticated with check (user_id = auth.uid());
create policy archive_imports_delete_self on public.archive_imports for delete to authenticated using (user_id = auth.uid());
create policy archive_threads_self on public.archive_threads for select to authenticated using (user_id = auth.uid());
create policy archive_threads_review_self on public.archive_threads for update to authenticated
  using (user_id = auth.uid() and conflict_with is not null) with check (user_id = auth.uid() and conflict_with is not null);
create policy memory_select_self on public.memory_facts for select to authenticated using (user_id = auth.uid());
create policy memory_insert_self on public.memory_facts for insert to authenticated with check (user_id = auth.uid());
create policy memory_update_self on public.memory_facts for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy memory_delete_self on public.memory_facts for delete to authenticated using (user_id = auth.uid());

create function private.set_memory_source() returns trigger
language plpgsql set search_path = '' as $$
declare
  excerpt text;
begin
  if tg_op = 'UPDATE' then
    new.revision := old.revision + 1;
    new.updated_at := now();
    new.created_at := old.created_at;
  else
    new.revision := 1;
    new.created_at := now();
    new.updated_at := now();
  end if;
  if new.source_thread_id is null then
    new.source_message_position := null;
    new.source_excerpt := null;
    return new;
  end if;
  if new.source_message_position is null then
    raise exception 'source_message_required' using errcode = '23514';
  end if;
  select thread.content->'messages'->new.source_message_position->>'text'
    into excerpt from public.archive_threads thread
    where thread.id = new.source_thread_id and thread.user_id = new.user_id;
  if excerpt is null or pg_catalog.btrim(excerpt) = '' then
    raise exception 'unknown_memory_source' using errcode = '23514';
  end if;
  new.source_excerpt := pg_catalog.left(excerpt, 280);
  return new;
end;
$$;

create trigger memory_set_source before insert or update on public.memory_facts
for each row execute function private.set_memory_source();

create function public.archive_stage(p_id uuid, p_start int, p_threads jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  batch public.archive_imports;
begin
  select * into batch from public.archive_imports where user_id = actor and id = p_id for update;
  if not found or batch.status <> 'staging' then
    raise exception 'archive_batch_unavailable' using errcode = 'P0002';
  end if;
  if p_start < 0 or jsonb_typeof(p_threads) <> 'array' or jsonb_array_length(p_threads) not between 1 and 30
      or p_start + jsonb_array_length(p_threads) > batch.total or pg_column_size(p_threads) > 4194304 then
    raise exception 'archive_chunk_invalid' using errcode = '23514';
  end if;
  insert into public.archive_staged_threads (user_id, batch_id, position, content)
    select actor, p_id, p_start + ord::int - 1, value
      from pg_catalog.jsonb_array_elements(p_threads) with ordinality as payload(value, ord)
    on conflict do nothing;
end;
$$;

create function public.archive_ready(p_id uuid) returns public.archive_imports
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  batch public.archive_imports;
begin
  select * into batch from public.archive_imports where user_id = actor and id = p_id for update;
  if not found or batch.status <> 'staging' then
    raise exception 'archive_batch_unavailable' using errcode = 'P0002';
  end if;
  if (select count(*) from public.archive_staged_threads where user_id = actor and batch_id = p_id) <> batch.total then
    raise exception 'archive_incomplete' using errcode = '23514';
  end if;
  update public.archive_imports set status = 'ready' where user_id = actor and id = p_id returning * into batch;
  return batch;
end;
$$;

create function public.archive_step(p_id uuid, p_cancel boolean default false) returns public.archive_imports
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  batch public.archive_imports;
  entry public.archive_staged_threads;
  original uuid;
  inserted uuid;
begin
  select * into batch from public.archive_imports where user_id = actor and id = p_id for update;
  if not found or batch.status = 'staging' then
    raise exception 'archive_batch_unavailable' using errcode = 'P0002';
  end if;
  if batch.status in ('complete', 'cancelled') then return batch; end if;
  if p_cancel then
    delete from public.archive_staged_threads where user_id = actor and batch_id = p_id;
    update public.archive_imports set status = 'cancelled'
    where user_id = actor and id = p_id returning * into batch;
    return batch;
  end if;

  -- Serialize the same account's dedup checks even when batches are processed concurrently.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text || '/' || batch.provider || '/' || batch.account, 0));
  for entry in select * from public.archive_staged_threads
    where user_id = actor and batch_id = p_id order by position limit 10
  loop
    original := null;
    select thread.id into original from public.archive_threads thread
      where thread.user_id = actor and thread.provider = batch.provider and thread.account = batch.account
        and thread.identity = entry.content->>'identity'
      order by (thread.conflict_with is not null), thread.created_at, thread.id limit 1;

    insert into public.archive_threads
      (user_id, batch_id, provider, account, identity, fingerprint, title, date, content, search_text, conflict_with)
      values (
        actor, p_id, batch.provider, batch.account, entry.content->>'identity', entry.content->>'fingerprint',
        entry.content->>'title', (entry.content->>'date')::timestamptz, entry.content,
        left(
          (entry.content->>'title') || ' ' || coalesce((
            select string_agg(msg.value->>'text', ' ' order by msg.ord)
            from pg_catalog.jsonb_array_elements(entry.content->'messages') with ordinality msg(value, ord)
          ), ''), 250000
        ), original
      )
      on conflict (user_id, provider, account, identity, fingerprint) do nothing
      returning id into inserted;

    batch.processed := batch.processed + 1;
    if inserted is null then batch.duplicates := batch.duplicates + 1;
    elsif original is null then batch.imported := batch.imported + 1;
    else batch.conflicts := batch.conflicts + 1;
    end if;

    delete from public.archive_staged_threads
      where user_id = actor and batch_id = p_id and position = entry.position;
  end loop;

  update public.archive_imports set
      status = case when batch.processed = batch.total then 'complete' else 'processing' end,
      processed = batch.processed, imported = batch.imported, duplicates = batch.duplicates, conflicts = batch.conflicts
    where user_id = actor and id = p_id returning * into batch;
  return batch;
end;
$$;

revoke all on function public.archive_stage(uuid, int, jsonb), public.archive_ready(uuid), public.archive_step(uuid, boolean) from public, anon;
grant execute on function public.archive_stage(uuid, int, jsonb), public.archive_ready(uuid), public.archive_step(uuid, boolean) to authenticated;

create function public.import_memory_facts(p_facts jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  entry jsonb;
  existing public.memory_facts;
  inserted int := 0;
  duplicates int := 0;
  conflicts int := 0;
  conflicting_keys text[] := '{}';
begin
  if actor is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if jsonb_typeof(p_facts) is distinct from 'array' or jsonb_array_length(p_facts) > 1000
    or pg_column_size(p_facts) > 4194304 then
    raise exception 'memory_import_invalid' using errcode = '23514';
  end if;
  for entry in select value from pg_catalog.jsonb_array_elements(p_facts) order by value->>'category', lower(value->>'fact_key')
  loop
    insert into public.memory_facts(user_id,category,fact_key,value,status,sensitivity)
      values(actor,entry->>'category',btrim(entry->>'fact_key'),btrim(entry->>'value'),'suggested',entry->>'sensitivity')
      on conflict (user_id,category,lower(fact_key)) do nothing;
    if found then
      inserted := inserted + 1;
    else
      select * into existing from public.memory_facts
        where user_id=actor and category=entry->>'category' and lower(fact_key)=lower(btrim(entry->>'fact_key'));
      if existing.value=btrim(entry->>'value') and existing.sensitivity=entry->>'sensitivity' then
        duplicates := duplicates + 1;
      else
        conflicts := conflicts + 1;
        if cardinality(conflicting_keys)<20 then conflicting_keys := array_append(conflicting_keys,entry->>'fact_key'); end if;
      end if;
    end if;
  end loop;
  return jsonb_build_object('imported',inserted,'duplicates',duplicates,'conflicts',conflicts,'conflictingKeys',conflicting_keys);
end;
$$;

revoke all on function public.import_memory_facts(jsonb) from public, anon;
grant execute on function public.import_memory_facts(jsonb) to authenticated;
