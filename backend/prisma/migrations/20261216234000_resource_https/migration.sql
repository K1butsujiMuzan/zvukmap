CREATE INDEX CONCURRENTLY artist_resource_https_kind_artist_idx
ON artist_resource(kind, artist_id)
WHERE (uri COLLATE "C" ~ '^[Hh][Tt][Tt][Pp][Ss]://([A-Za-z0-9]+(-[A-Za-z0-9]+)*\.)*[A-Za-z][A-Za-z0-9]*(-[A-Za-z0-9]+)*([/?#]|$)');
