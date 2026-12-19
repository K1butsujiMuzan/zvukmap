BEGIN;
SET LOCAL lock_timeout = '500ms';

ALTER TABLE artist_catalog_order
    ADD COLUMN historical_order smallint NOT NULL DEFAULT 0;
ALTER TABLE artist_catalog_order
    ADD CONSTRAINT artist_catalog_order_history_check CHECK (historical_order IN (0, 1)) NOT VALID;

ALTER TABLE artist_catalog_order_state
    ADD COLUMN historical_active boolean NOT NULL DEFAULT false,
    ADD COLUMN historical_high_water integer,
    ADD COLUMN historical_last_artist_id integer NOT NULL DEFAULT 0;

CREATE TABLE artist_catalog_history_dirty (
    artist_id integer PRIMARY KEY,
    changed_xid text NOT NULL
);

CREATE FUNCTION artist_historical_order(
    kind text, birth_year smallint, death_year smallint,
    active_from_year smallint, active_to_year smallint
) RETURNS smallint LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT CASE WHEN
      ((kind = 'PERSON' AND (death_year IS NOT NULL OR active_to_year IS NOT NULL))
       OR (kind = 'GROUP' AND birth_year IS NULL AND death_year IS NULL AND active_to_year IS NOT NULL))
      AND least(birth_year, death_year, active_from_year, active_to_year) > 0
      AND greatest(birth_year, death_year, active_from_year, active_to_year) < 1950
      AND (birth_year <= death_year) IS NOT FALSE
      AND (active_from_year <= active_to_year) IS NOT FALSE
      AND (birth_year <= active_from_year) IS NOT FALSE
      AND (birth_year <= active_to_year) IS NOT FALSE
      AND (active_from_year <= death_year) IS NOT FALSE
      AND (active_to_year <= death_year) IS NOT FALSE
      THEN 1 ELSE 0 END::smallint;
$$;

CREATE OR REPLACE FUNCTION catalog_order_new_artist() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO artist_catalog_order (artist_id, historical_order)
    VALUES (NEW.id, artist_historical_order(
        NEW.kind, NEW.birth_year, NEW.death_year, NEW.active_from_year, NEW.active_to_year
    ));
    RETURN NULL;
END;
$$;

CREATE FUNCTION catalog_order_mark_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO artist_catalog_history_dirty (artist_id, changed_xid)
    VALUES (NEW.id, pg_current_xact_id()::text)
    ON CONFLICT (artist_id) DO UPDATE SET changed_xid = EXCLUDED.changed_xid
    WHERE artist_catalog_history_dirty.changed_xid IS DISTINCT FROM EXCLUDED.changed_xid;
    RETURN NULL;
END;
$$;

CREATE TRIGGER catalog_order_artist_history
    AFTER UPDATE OF kind, birth_year, death_year, active_from_year, active_to_year ON artist
    FOR EACH ROW WHEN (
        (OLD.kind, OLD.birth_year, OLD.death_year, OLD.active_from_year, OLD.active_to_year)
        IS DISTINCT FROM
        (NEW.kind, NEW.birth_year, NEW.death_year, NEW.active_from_year, NEW.active_to_year)
    ) EXECUTE FUNCTION catalog_order_mark_history();

CREATE TABLE artist_life_date_change (
    run_id integer NOT NULL,
    artist_id integer NOT NULL,
    mbid text NOT NULL,
    source_line integer NOT NULL CHECK (source_line > 0),
    before_birth_year smallint,
    before_death_year smallint,
    after_birth_year smallint,
    after_death_year smallint,
    changed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (run_id, artist_id),
    CONSTRAINT artist_life_date_change_run_id_fkey
        FOREIGN KEY (run_id) REFERENCES import_run(id) ON DELETE RESTRICT
);

COMMIT;
