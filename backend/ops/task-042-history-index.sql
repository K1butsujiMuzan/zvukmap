\set ON_ERROR_STOP on
SET lock_timeout = '2s';
SET statement_timeout = '0';

ALTER TABLE artist_catalog_order VALIDATE CONSTRAINT artist_catalog_order_history_check;

CREATE INDEX CONCURRENTLY IF NOT EXISTS artist_catalog_order_history_page_idx
    ON artist_catalog_order (tier, historical_order, popularity_order, editorial_order, missing_facts, artist_id);
