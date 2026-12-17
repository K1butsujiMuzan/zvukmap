BEGIN;

CREATE TABLE artist_catalog_order (
    artist_id integer PRIMARY KEY,
    tier smallint NOT NULL DEFAULT 4 CHECK (tier BETWEEN 0 AND 4),
    -- Negative values sort observed popularity descending; 1 means missing.
    popularity_order numeric(24,6) NOT NULL DEFAULT 1 CHECK (popularity_order <= 0 OR popularity_order = 1),
    editorial_order integer NOT NULL DEFAULT 2147483647 CHECK (editorial_order > 0),
    missing_facts smallint NOT NULL DEFAULT 3 CHECK (missing_facts BETWEEN 0 AND 3),
    CONSTRAINT artist_catalog_order_artist_id_fkey FOREIGN KEY (artist_id) REFERENCES artist(id) ON DELETE CASCADE
);
CREATE INDEX artist_catalog_order_page_idx ON artist_catalog_order
    (tier, popularity_order, editorial_order, missing_facts, artist_id);

CREATE TABLE artist_catalog_order_state (
    id integer PRIMARY KEY CHECK (id = 1),
    high_water integer,
    last_artist_id integer NOT NULL DEFAULT 0,
    ready boolean NOT NULL DEFAULT false,
    revision integer NOT NULL DEFAULT 1,
    editorial_mbids text[] NOT NULL DEFAULT '{}',
    metric text[] NOT NULL DEFAULT '{}' CHECK (cardinality(metric) IN (0, 3))
);
INSERT INTO artist_catalog_order_state (id) VALUES (1);

CREATE TABLE artist_catalog_order_dirty (
    artist_id integer PRIMARY KEY,
    changed_xid text NOT NULL
);

CREATE FUNCTION catalog_order_new_artist() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO artist_catalog_order (artist_id) VALUES (NEW.id);
    RETURN NULL;
END;
$$;
CREATE TRIGGER catalog_order_new_artist AFTER INSERT ON artist
    FOR EACH ROW EXECUTE FUNCTION catalog_order_new_artist();

CREATE FUNCTION catalog_order_mark_artist(target integer) RETURNS void LANGUAGE sql AS $$
    INSERT INTO artist_catalog_order_dirty (artist_id, changed_xid)
    VALUES (target, pg_current_xact_id()::text)
    ON CONFLICT (artist_id) DO UPDATE SET changed_xid = EXCLUDED.changed_xid
    WHERE artist_catalog_order_dirty.changed_xid IS DISTINCT FROM EXCLUDED.changed_xid;
$$;

CREATE FUNCTION catalog_order_mark_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        -- Each trigger passes only columns that can change the computed order.
        IF NOT EXISTS (
            SELECT 1 FROM unnest(TG_ARGV) column_name
            WHERE to_jsonb(OLD)->column_name IS DISTINCT FROM to_jsonb(NEW)->column_name
        ) THEN
            RETURN NULL;
        END IF;
    END IF;
    IF TG_OP <> 'DELETE' THEN
        PERFORM catalog_order_mark_artist(NEW.artist_id);
    END IF;
    IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND OLD.artist_id <> NEW.artist_id) THEN
        PERFORM catalog_order_mark_artist(OLD.artist_id);
    END IF;
    RETURN NULL;
END;
$$;

CREATE TRIGGER catalog_order_geo AFTER INSERT OR DELETE OR UPDATE OF artist_id, area_id, kind ON artist_geo
    FOR EACH ROW EXECUTE FUNCTION catalog_order_mark_change('artist_id','area_id','kind');
CREATE TRIGGER catalog_order_genre AFTER INSERT OR DELETE OR UPDATE OF artist_id ON artist_genre
    FOR EACH ROW EXECUTE FUNCTION catalog_order_mark_change('artist_id');
CREATE TRIGGER catalog_order_recording AFTER INSERT OR DELETE OR UPDATE OF artist_id ON recording_artist
    FOR EACH ROW EXECUTE FUNCTION catalog_order_mark_change('artist_id');
CREATE TRIGGER catalog_order_release_group AFTER INSERT OR DELETE OR UPDATE OF artist_id ON release_group_artist
    FOR EACH ROW EXECUTE FUNCTION catalog_order_mark_change('artist_id');
CREATE TRIGGER catalog_order_popularity AFTER INSERT OR DELETE OR UPDATE OF artist_id, source_code, platform, metric_code, value ON artist_popularity
    FOR EACH ROW EXECUTE FUNCTION catalog_order_mark_change('artist_id','source_code','platform','metric_code','value');
CREATE TRIGGER catalog_order_mbid_insert AFTER INSERT ON artist_external_id
    FOR EACH ROW WHEN (NEW.source_code = 'musicbrainz' AND NEW.namespace = 'artist_mbid')
    EXECUTE FUNCTION catalog_order_mark_change();
CREATE TRIGGER catalog_order_mbid_delete AFTER DELETE ON artist_external_id
    FOR EACH ROW WHEN (OLD.source_code = 'musicbrainz' AND OLD.namespace = 'artist_mbid')
    EXECUTE FUNCTION catalog_order_mark_change();
CREATE TRIGGER catalog_order_mbid_update AFTER UPDATE OF artist_id, namespace, source_code, external_id ON artist_external_id
    FOR EACH ROW WHEN ((NEW.source_code = 'musicbrainz' AND NEW.namespace = 'artist_mbid')
        OR (OLD.source_code = 'musicbrainz' AND OLD.namespace = 'artist_mbid'))
    EXECUTE FUNCTION catalog_order_mark_change('artist_id','namespace','source_code','external_id');

CREATE FUNCTION catalog_order_mark_area() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO artist_catalog_order_dirty (artist_id, changed_xid)
    SELECT DISTINCT g.artist_id, pg_current_xact_id()::text
    FROM artist_geo g WHERE g.area_id = NEW.id OR g.area_id IN (
        SELECT id FROM geo_area WHERE country_id = NEW.id
    )
    ORDER BY g.artist_id
    ON CONFLICT (artist_id) DO UPDATE SET changed_xid = EXCLUDED.changed_xid;
    RETURN NULL;
END;
$$;
CREATE TRIGGER catalog_order_area AFTER UPDATE OF country_id, map_id ON geo_area
    FOR EACH ROW WHEN (OLD.country_id IS DISTINCT FROM NEW.country_id OR OLD.map_id IS DISTINCT FROM NEW.map_id)
    EXECUTE FUNCTION catalog_order_mark_area();

COMMIT;
