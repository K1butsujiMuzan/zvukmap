#!/usr/bin/env bash
# Run from the isolated CLI directory. The caller supplies the task and its arguments.
set -eu
umask 077
mode=$1
shift
[[ $mode == photos || $mode == covers || $mode == albums ]] || exit 64
api=https://zvukmap-api.duckdns.org/api
resolve=zvukmap-api.duckdns.org:443:127.0.0.1
exec 9>"$mode.lock"
flock -n 9 || exit 75
check() {
  local stats
  stats=$(docker exec backend-db sh -c 'PGOPTIONS="-c default_transaction_read_only=on -c statement_timeout=1500" psql -XAt -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "select count(*) from pg_stat_activity where state=\$\$active\$\$"' 2>/dev/null) || return 1
  [[ $stats =~ ^[0-9]+$ && $stats -lt 12 ]] &&
  awk '$1=="MemAvailable:" {exit ($2<1500000)}' /proc/meminfo &&
  awk '{exit ($1>3.5)}' /proc/loadavg &&
  df -Pk . | awk 'END {exit ($4<20971520)}' &&
  curl -fsS --resolve "$resolve" --max-time 2 "$api/health" | grep -q '"status":"ok"' &&
  curl -fsS --resolve "$resolve" --max-time 3 -o /dev/null "$api/artists/24635"
}
check || { echo "preflight failed"; exit 1; }
echo "$$" > "$mode.pid"
echo "$(date -Is) start $mode"
# timeout forwards TERM to its process group, including archive readers.
seconds=28740
if [[ -n ${STOP_AT:-} ]]; then
  remaining=$((STOP_AT-$(date +%s)-60))
  if ((remaining<seconds)); then seconds=$remaining; fi
fi
((seconds>0)) || exit 124
timeout -k 50s "${seconds}s" ionice -c 3 nice -n 15 "$@" &
task=$!
stop() {
  echo "$(date -Is) stopping $mode"
  kill -TERM "$task" 2>/dev/null || true
}
trap stop TERM INT HUP
failures=0
while kill -0 "$task" 2>/dev/null; do
  sleep 20 &
  wait $! || true
  if check; then
    failures=0
  else
    failures=$((failures+1))
    echo "$(date -Is) check failed $failures"
    if (( failures >= 2 )); then stop; break; fi
  fi
done
result=0
wait "$task" || result=$?
echo "$(date -Is) exit $mode $result"
exit "$result"
