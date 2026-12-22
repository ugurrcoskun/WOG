#!/usr/bin/env bash
# An isolated, socket-only cluster. Never use a supplied URL, project DB, or a running server.
set -euo pipefail
cd "$(dirname "$0")/.."
if ! command -v initdb >/dev/null; then
  for path in /opt/homebrew/opt/postgresql@{17,16}/bin /usr/local/opt/postgresql@{17,16}/bin /usr/lib/postgresql/{18,17,16,15}/bin; do
    if [[ -x "$path/initdb" ]]; then export PATH="$path:$PATH"; break; fi
  done
fi
command -v initdb >/dev/null || { echo 'Install PostgreSQL 15+ including pgcrypto and initdb.' >&2; exit 1; }
unset PGHOST PGHOSTADDR PGPORT PGUSER PGSERVICE PGSERVICEFILE PGDATABASE PGOPTIONS PGPASSFILE PGPASSWORD
# The UNIX socket path must fit in sockaddr_un on macOS.
cluster="$(mktemp -d /tmp/wog-postgres.XXXXXXXX)"
cleanup() {
  if [[ -e "$cluster/data/postmaster.pid" ]]; then pg_ctl -D "$cluster/data" -m immediate -w stop >/dev/null; fi
  rm -rf -- "$cluster"
}
trap cleanup EXIT
initdb -D "$cluster/data" --no-locale -E UTF8 -U postgres --auth-local=trust --auth-host=reject > /dev/null
pg_ctl -D "$cluster/data" -l "$cluster/server.log" -o "-c listen_addresses='' -k $cluster" -w start >/dev/null
export PGHOST="$cluster" PGUSER=postgres PGDATABASE=postgres PGPORT=5432
psql -X -qAt -v ON_ERROR_STOP=1 -c 'select version()'
for file in supabase/tests/bootstrap.sql supabase/migrations/*.sql supabase/tests/*_test.sql; do
  echo "Checking $file"
  psql -X -q -v ON_ERROR_STOP=1 -f "$file" >/dev/null
done

echo 'Checking competing event creates, revisions and membership revocation on two connections'
sql() { psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
sql -f supabase/tests/concurrent_setup.sql >/dev/null
owner=10000000-0000-4000-8000-000000000001
admin=10000000-0000-4000-8000-000000000002
team="$(sql -c "select id from public.workspaces where name='Race' and owner_user_id='$owner'")"
# Hold the winner's workspace lock until PostgreSQL reports the second session
# is blocked. A finite timeout ensures broken locking cannot hang the test.
race() {
  local first="$1" second="$2" expected="$3" winner waiter
  mkfifo "$cluster/commands"
  sql < "$cluster/commands" > "$cluster/first" &
  winner=$!
  exec 3>"$cluster/commands"
  echo "begin; set local role authenticated; set local \"request.jwt.claim.sub\"='$owner'; $first;" >&3
  echo "\\echo ready" >&3
  for _ in {1..100}; do
    if grep -q '^ready$' "$cluster/first"; then break; fi
    sleep 0.05
  done
  grep -q '^ready$' "$cluster/first" || { echo 'First transaction did not start' >&2; exit 1; }
  PGAPPNAME=wog_waiter sql -c "begin; set local role authenticated; set local \"request.jwt.claim.sub\"='$admin'; $second; commit" \
    > "$cluster/second" 2>"$cluster/waiter-error" 3>&- &
  waiter=$!
  local waiting=''
  for _ in {1..100}; do
    waiting="$(sql -c "select 1 from pg_stat_activity where application_name='wog_waiter' and wait_event_type='Lock'" 3>&-)"
    if [[ "$waiting" == 1 ]]; then break; fi
    sleep 0.05
  done
  echo 'commit;' >&3
  exec 3>&-
  wait "$winner"
  rm "$cluster/commands"
  [[ "$waiting" == 1 ]] || { echo 'Second connection did not wait for first transaction' >&2; exit 1; }
  if wait "$waiter"; then
    grep -qx "$expected" "$cluster/second" || { echo "Expected $expected from competing writer" >&2; exit 1; }
  elif [[ "$expected" != forbidden ]] || ! grep -q 'forbidden' "$cluster/waiter-error"; then
    cat "$cluster/waiter-error" >&2
    exit 1
  fi
}
create_event="select public.save_record('$team','{\"kind\":\"event\",\"title\":\"Race\",\"starts_at\":\"2030-05-01T12:00:00Z\",\"ends_at\":\"2030-05-01T13:00:00Z\"}',gen_random_uuid())->>'status'"
race "$create_event" "$create_event" duplicate
grep -qx created "$cluster/first"
event="$(sql -c "select id from public.records where workspace_id='$team'")"
update_event="select public.save_record('$team','{\"title\":\"Winner\"}',gen_random_uuid(),'$event',1)->>'status'"
race "$update_event" "$update_event" stale
grep -qx updated "$cluster/first"
race "select public.set_member_role('$team','$admin','revoked')" "$create_event" forbidden
[[ "$(sql -c "select count(*) from public.records where workspace_id='$team'")" == 1 ]]
echo 'Database regression checks passed.'
