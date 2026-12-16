#!/usr/bin/env bash
# Read-only export of unambiguous production album MBIDs with priority tiers.
set -euo pipefail
umask 077
ids=$(awk 'length($1)==36 && $1 ~ /^[a-f0-9-]+$/ {print $1}' data/photo-priority.txt | paste -sd, -)
[[ $ids =~ ^[a-f0-9,-]+$ ]] || exit 1
docker exec -i backend-db sh -c 'PGOPTIONS="-c default_transaction_read_only=on -c lock_timeout=300 -c statement_timeout=60000 -c max_parallel_workers_per_gather=0" psql -v ON_ERROR_STOP=1 -XAt -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<SQL > albums.tmp
COPY (
WITH priority AS (
  SELECT artist_id,1 AS tier FROM artist_external_id
  WHERE namespace='artist_mbid' AND source_code='musicbrainz'
    AND external_id=ANY(string_to_array('$ids',','))
  UNION ALL
  SELECT DISTINCT g.artist_id,2 FROM artist_geo g
  JOIN geo_area a ON a.id=g.area_id LEFT JOIN geo_area c ON c.id=a.country_id
  WHERE coalesce(c.iso_alpha2,a.iso_alpha2)='RU'
), ranked AS (
  SELECT release_group_id,min(tier) AS tier FROM priority
  JOIN release_group_artist USING(artist_id) GROUP BY release_group_id
)
SELECT min(x.external_id),coalesce(min(r.tier),3)
FROM release_group g JOIN release_group_external_id x ON x.release_group_id=g.id
LEFT JOIN ranked r ON r.release_group_id=g.id
WHERE g.kind='ALBUM' AND x.namespace='release_group_mbid' AND x.source_code='musicbrainz'
GROUP BY g.id HAVING count(*)=1
) TO STDOUT;
SQL
test -s albums.tmp
mv -n albums.tmp albums.tsv
awk '{n[$2]++} END {print NR,n[1],n[2],n[3]}' albums.tsv
