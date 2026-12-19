CREATE INDEX CONCURRENTLY artist_alias_prefix_idx ON artist_alias (name_key text_pattern_ops, artist_id);
