import { Client } from 'pg';
import { mapLinkKinds } from '../../analytics/territory-artists.js';
import type { Claim } from './playback-source.js';

export type CatalogMatch = {
  mbid: string;
  recordingId: number;
  artistMbids: (string | null)[];
  countries: string[];
};
type Lookup = { mbid: string; details: boolean; isrcs: string[] };

export class PlaybackCatalog {
  private readonly client: Client;
  sqlQueries = 0;

  constructor(connectionString: string) {
    this.client = new Client({
      connectionString,
      connectionTimeoutMillis: 5_000,
      query_timeout: 20_000,
    });
    // Outstanding and subsequent queries already reject on a lost connection.
    this.client.on('error', () => {});
  }

  async connect() {
    await this.client.connect();
    this.sqlQueries++;
    await this.client.query(`SELECT
      set_config('default_transaction_read_only', 'on', false),
      set_config('statement_timeout', '15s', false),
      set_config('lock_timeout', '3s', false),
      set_config('jit', 'off', false),
      set_config('application_name', 'mb_playback_extract', false)`);
  }

  close() {
    return this.client.end();
  }

  async recordings(batch: Lookup[]) {
    this.sqlQueries++;
    // Restrict credit/geography work to recordings with URL claims.
    const result = await this.client.query<CatalogMatch & { isrcs: string[] }>(
      `SELECT input.mbid, r.recording_id AS "recordingId",
        CASE WHEN input.details THEN ARRAY(
          SELECT DISTINCT a.external_id
          FROM recording_artist credit
          LEFT JOIN artist_external_id a ON a.artist_id = credit.artist_id
            AND a.source_code = 'musicbrainz' AND a.namespace = 'artist_mbid'
          WHERE credit.recording_id = r.recording_id
          ORDER BY a.external_id LIMIT 17
        ) ELSE '{}'::text[] END AS "artistMbids",
        CASE WHEN input.details THEN ARRAY(
          SELECT DISTINCT country.iso_alpha2
          FROM recording_artist credit
          JOIN artist_geo ag ON ag.artist_id = credit.artist_id AND ag.kind = ANY($2::text[])
          JOIN geo_area area ON area.id = ag.area_id
          JOIN geo_area country ON country.id = COALESCE(area.country_id, area.id)
            AND country.kind = 'COUNTRY'
          WHERE credit.recording_id = r.recording_id
            AND country.iso_alpha2 ~ '^[A-Z]{2}$'
          ORDER BY 1
        ) ELSE '{}'::text[] END AS countries,
        ARRAY(
          SELECT DISTINCT i.isrc FROM recording_isrc i
          WHERE i.recording_id = r.recording_id AND i.isrc = ANY(input.isrcs)
        ) AS isrcs
      FROM jsonb_to_recordset($1::jsonb) input(mbid text, details boolean, isrcs text[])
      JOIN recording_external_id r ON r.source_code = 'musicbrainz'
        AND r.namespace = 'recording_mbid' AND r.external_id = input.mbid`,
      [JSON.stringify(batch), mapLinkKinds],
    );
    return result.rows;
  }

  async owners(batch: Pick<Claim, 'namespace' | 'id'>[]) {
    this.sqlQueries++;
    // Keep each lookup bounded by the primary key while checking all sources.
    const result = await this.client.query<{
      namespace: string;
      id: string;
      recordingId: number;
    }>(
      `SELECT DISTINCT input.namespace, input.id, e.recording_id AS "recordingId"
      FROM jsonb_to_recordset($1::jsonb) input(namespace text, id text)
      CROSS JOIN data_source s
      CROSS JOIN LATERAL (
        SELECT r.recording_id
        FROM recording_external_id r
        WHERE r.source_code = s.code
          AND r.namespace = input.namespace
          AND r.external_id = input.id
        LIMIT 1
      ) e`,
      [JSON.stringify(batch)],
    );
    return result.rows;
  }
}
