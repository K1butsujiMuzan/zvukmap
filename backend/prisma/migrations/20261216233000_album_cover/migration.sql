BEGIN;
SET LOCAL lock_timeout = '500ms';
CREATE TABLE album_cover (
  group_id integer PRIMARY KEY REFERENCES release_group(id) ON DELETE RESTRICT,
  group_mbid uuid NOT NULL UNIQUE,
  release_mbid uuid NOT NULL UNIQUE,
  source text NOT NULL CHECK (source = 'cover_art_archive'),
  snapshot_at timestamptz(6) NOT NULL,
  imported_at timestamptz(6) NOT NULL DEFAULT now()
);
COMMIT;
