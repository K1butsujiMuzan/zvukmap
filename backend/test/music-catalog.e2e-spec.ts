import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import { getTestDatabaseUrl } from './e2e-database.js';

const db = new Client({ connectionString: getTestDatabaseUrl() });

async function migrate(name: string) {
  // Let the test transaction own rollback for the entire upgrade.
  const sql = readFileSync(`prisma/migrations/${name}/migration.sql`, 'utf8')
    .replace(/^BEGIN;/, '')
    .replace(/COMMIT;\s*$/, '');
  await db.query(sql);
}

async function rejectWrite(sql: string, code: string | RegExp = '23514') {
  await db.query('SAVEPOINT attempt');
  await expect(db.query(sql)).rejects.toMatchObject({
    code: typeof code === 'string' ? code : expect.stringMatching(code),
  });
  await db.query('ROLLBACK TO attempt');
  await db.query('RELEASE attempt');
}

const snapshot = async () =>
  (
    await db.query(`
 SELECT row_to_json(u) AS account,row_to_json(g) AS area,row_to_json(a) AS artist,row_to_json(i) AS run
 FROM "user" u CROSS JOIN geo_area g CROSS JOIN artist a CROSS JOIN import_run i
 ORDER BY a.id`)
  ).rows;

describe('Music catalog upgrade', () => {
  beforeAll(async () => {
    await db.connect();
    await db.query(
      'BEGIN; CREATE SCHEMA music_upgrade; SET LOCAL search_path TO music_upgrade',
    );
    await migrate('20261214131104_init');
    await migrate('20261215120000_geography');
    await migrate('20261215160000_catalog_import');
    await db.query(`
 INSERT INTO "user"(id,name,email,"updatedAt") VALUES ('u','Test','u@example.org',now());
 INSERT INTO data_source(code,name) VALUES ('s','Test');
 INSERT INTO geo_area(kind,map_id,name,source_code,observed_at) VALUES ('COUNTRY','xx','Test','s',now());
 INSERT INTO artist(id,name,name_key,kind,source_code,observed_at) VALUES (1,'A','a','GROUP','s',now()),(2,'A','a','PERSON','s',now());
 INSERT INTO import_run(kind,state,params,rules_version) VALUES ('BASE_CATALOG','PENDING','{}','1');`);
    const before = await snapshot();
    expect(before).toHaveLength(2);
    await migrate('20261215190000_music_catalog');
    expect(await snapshot()).toEqual(before);
    await db.query(`
 INSERT INTO release_group(id,title,kind,source_code,observed_at) VALUES (1,'R','EP','s',now());
 INSERT INTO release(id,title,group_id,source_code,observed_at) VALUES (1,'R',1,'s',now()),(2,'R',NULL,'s',now());
 INSERT INTO recording(id,title,source_code,observed_at) VALUES (1,'A','s',now()),(2,'A','s',now());
 `);
  });
  afterAll(async () => {
    try {
      await db.query('ROLLBACK');
    } finally {
      await db.end();
    }
  });
  beforeEach(async () => {
    await db.query('SAVEPOINT scenario');
  });
  afterEach(async () => {
    await db.query('ROLLBACK TO scenario');
  });

  it.each(['release_group', 'release', 'recording'])(
    'deduplicates %s IDs within source and namespace',
    async (table) => {
      const insert = `INSERT INTO ${table}_external_id (${table}_id,namespace,external_id,method,evidence_ref,confirmed_at,source_code,observed_at)
 VALUES (1,'${table}_mbid','12345678-abcd-1234-abcd-123456789012','NATIVE_ID','test',now(),'s',now())`;
      await db.query(insert);
      expect(
        (await db.query(insert + ' ON CONFLICT DO NOTHING')).rowCount,
      ).toBe(0);
      await rejectWrite(insert, '23505');
      await rejectWrite(insert.replace('abcd', 'ABCD'));
      await db.query(insert.replace(table + '_mbid', 'other'));
      await rejectWrite(
        insert.replace('(1,', '(99,').replace('12345678-', '12345679-'),
        '23503',
      );
    },
  );

  it('keeps positions, credits and ISRC independent', async () => {
    const track = `INSERT INTO release_track(release_id,medium_position,track_position,recording_id,source_code,observed_at) VALUES (1,1,0,1,'s',now())`;
    await db.query(track);
    await rejectWrite(track, '23505');
    await rejectWrite(track.replace('1,1,0', '1,0,1'));
    await rejectWrite(track.replace('1,1,0', '1,1,-1'));
    await db.query(track.replace('1,1,0', '2,1,1'));
    await rejectWrite(
      "UPDATE release_track SET mb_track_id='12345678-abcd-1234-abcd-123456789012'",
      '23505',
    );
    await db.query(`INSERT INTO release_artist VALUES (1,1,'s',now());
 INSERT INTO recording_artist VALUES (1,2,'s',now());
 INSERT INTO recording_isrc VALUES (1,'USABC1200001','s',now()),(2,'USABC1200001','s',now())`);
    await rejectWrite("UPDATE recording_isrc SET isrc='bad'");
    await rejectWrite('DELETE FROM recording WHERE id=1', /^(23503|23001)$/);
    await rejectWrite('UPDATE recording SET duration_ms=0');
    await rejectWrite('UPDATE release SET release_year=-1');
  });

  it('checks membership, rights, URI and metric domains', async () => {
    await db.query(`INSERT INTO artist_member VALUES (1,2,'s',now());
 INSERT INTO artist_resource(artist_id,kind,uri,source_code,observed_at) VALUES (1,'CONTACT','mailto:a@example.org','s',now());
 INSERT INTO recording_playback(recording_id,platform,kind,uri,source_code,observed_at) VALUES (1,'p','EXTERNAL_LINK','https://example.org','s',now());
 INSERT INTO artist_popularity(artist_id,platform,metric_code,value,source_code,observed_at) VALUES (1,'p','plays',0,'s',now())`);
    await rejectWrite('UPDATE artist_member SET member_id=group_id');
    await rejectWrite(
      "UPDATE artist_resource SET kind='IMAGE',uri='https://example.org'",
    );
    await rejectWrite("UPDATE artist_resource SET kind='SOCIAL'");
    await rejectWrite("UPDATE recording_playback SET kind='PREVIEW'");
    await rejectWrite("UPDATE recording_playback SET uri='http://example.org'");
    await rejectWrite("UPDATE artist_popularity SET value='NaN'");
    await rejectWrite('UPDATE artist_popularity SET value=-1');
  });
});
