#!/usr/bin/env bash
# Read from the isolated CLI directory. Wait only when requested by the overnight operator.
set -eu
umask 077
run=$1
[[ $run =~ ^[0-9]+$ ]]
if [[ ${2:-} == wait ]]; then
  for job in photos covers albums; do
    flock -w 28800 "$job.lock" true || echo "$job still locked"
  done
fi
date -Is
uptime
free -m
df -h .
for job in photos covers albums; do
  if flock -n "$job.lock" true; then echo "$job idle"; else echo "$job active"; fi
  if [[ -f $job.log ]]; then tail -n 2 "$job.log"; fi
done
curl -fsS --max-time 3 --resolve zvukmap-api.duckdns.org:443:127.0.0.1 https://zvukmap-api.duckdns.org/api/health || echo "health failed"
echo
if [[ -f caa/cursor.json ]]; then cat caa/cursor.json; echo; fi
if [[ -f caa/candidates.txt ]]; then
  awk '{n[$1]++} END {print "offline candidates",NR,n[1],n[2],n[3]}' caa/candidates.txt
  wc -l caa/ambiguous.txt
fi
docker exec -i backend-db sh -c 'PGOPTIONS="-c default_transaction_read_only=on -c statement_timeout=3500 -c max_parallel_workers_per_gather=0" psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
SELECT id,state FROM import_run WHERE id IN (11,14);
SELECT covers,albums,round(100.0*covers/nullif(albums,0),6) AS percent FROM
 (SELECT (SELECT count(*) FROM album_cover) covers, count(*) albums FROM release_group WHERE kind='ALBUM') t;
SELECT images,artists,round(100.0*images/nullif(artists,0),6) AS percent FROM
 (SELECT (SELECT count(DISTINCT artist_id) FROM artist_resource WHERE kind='IMAGE') images, count(*) artists FROM artist) t;
SQL
nice -n 15 node --env-file=.env dist/importer/photos/main.js --status "$run" --stats
