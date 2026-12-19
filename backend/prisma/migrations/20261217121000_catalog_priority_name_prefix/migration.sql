CREATE INDEX CONCURRENTLY artist_name_prefix_idx ON artist (name_key text_pattern_ops, id);
