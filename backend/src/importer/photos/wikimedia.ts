import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import { photo, isPhotoName } from './commons.js';

const userAgent = 'MusicMap/1.0 (https://github.com/K1butsujiMuzan/zvukmap)';
// wbgetentities returns all claims, including properties unrelated to photos.
async function readJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new SyntaxError();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    bytes += part.value.byteLength;
    if (bytes > 32 * 1024 * 1024) {
      await reader.cancel();
      throw Error('RESPONSE_TOO_LARGE');
    }
    chunks.push(part.value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}
const qid = z.string().regex(/^Q[1-9]\d{0,14}$/);
const bindings = z.object({
  results: z.object({
    bindings: z.array(
      z.object({
        mbid: z.object({ value: z.uuid() }),
        item: z.object({
          value: z
            .string()
            .regex(/^https?:\/\/www\.wikidata\.org\/entity\/Q[1-9]\d{0,14}$/),
        }),
      }),
    ),
  }),
});
const value = z.object({ value: z.string() });
const statements = z.object({
  results: z.object({
    bindings: z.array(
      z.object({
        item: value,
        mbid: value.optional(),
        image: value.optional(),
        rank: value.optional(),
      }),
    ),
  }),
});
const pages = z.object({
  query: z.object({
    pages: z.array(z.object({ title: z.string() }).passthrough()),
    normalized: z
      .array(z.object({ from: z.string(), to: z.string() }))
      .optional(),
  }),
});

export function facts(input: unknown) {
  const result = new Map<
    string,
    { mbids: string[]; images: { name: string; preferred: boolean }[] }
  >();
  for (const row of statements.parse(input).results.bindings) {
    const id = qid.parse(
      row.item.value.replace(/^https?:\/\/www\.wikidata\.org\/entity\//, ''),
    );
    const entry = result.get(id) ?? {
      mbids: new Array<string>(),
      images: new Array<{ name: string; preferred: boolean }>(),
    };
    if (row.mbid) entry.mbids.push(row.mbid.value.toLowerCase());
    if (row.image) {
      const prefix =
        /^https?:\/\/commons\.wikimedia\.org\/wiki\/Special:FilePath\//;
      if (!prefix.test(row.image.value)) throw Error('INVALID_FILE_URL');
      const name = decodeURIComponent(
        row.image.value.replace(prefix, ''),
      ).replaceAll('_', ' ');
      if (isPhotoName(name) && !entry.images.some((i) => i.name === name))
        entry.images.push({
          name,
          preferred: !!row.rank?.value.endsWith('#PreferredRank'),
        });
    }
    result.set(id, entry);
  }
  for (const entry of result.values())
    entry.images = entry.images
      .sort(
        (a, b) =>
          Number(b.preferred) - Number(a.preferred) ||
          a.name.localeCompare(b.name),
      )
      .slice(0, 4);
  return result;
}

const claim = z.object({
  rank: z.enum(['preferred', 'normal', 'deprecated']),
  mainsnak: z.object({
    snaktype: z.enum(['value', 'novalue', 'somevalue']),
    datavalue: value.optional(),
  }),
});
const entitySchema = z.object({
  id: qid,
  claims: z.object({
    P434: z.array(claim).optional(),
    P18: z.array(claim).optional(),
  }),
});
export function actionFacts(body: unknown, ids: string[]) {
  const { entities } = z
    .object({ entities: z.record(z.string(), z.unknown()) })
    .parse(body);
  const result = new Map<
    string,
    { mbids: string[]; images: { name: string; preferred: boolean }[] }
  >();
  for (const id of ids) {
    const raw = entities[id];
    if (
      z
        .object({
          id: z.literal(id),
          missing: z.union([z.literal(true), z.literal('')]),
        })
        .safeParse(raw).success
    )
      continue;
    const entity = entitySchema.parse(raw);
    if (entity.id !== id) throw Error('ENTITY_MISMATCH');
    const values = (rows: z.infer<typeof claim>[] = []) =>
      rows
        .filter(
          (r) => r.rank !== 'deprecated' && r.mainsnak.snaktype === 'value',
        )
        .map((r) => ({
          name: value.parse(r.mainsnak.datavalue).value,
          preferred: r.rank === 'preferred',
        }));
    const mbids = values(entity.claims.P434).map((r) => r.name.toLowerCase());
    const images = values(entity.claims.P18)
      .filter((r) => isPhotoName(r.name))
      .sort(
        (a, b) =>
          Number(b.preferred) - Number(a.preferred) ||
          a.name.localeCompare(b.name),
      )
      .slice(0, 4);
    result.set(id, { mbids, images });
  }
  return result;
}
export class Wikimedia {
  temporaryErrors = 0;
  retryAt = 0;
  get count() {
    return this.used;
  }
  private cooldown = new Map<string, number>();
  requests: {
    commons: number;
    sparql: number;
    retries: number;
    action?: number;
  } = { commons: 0, sparql: 0, retries: 0, action: 0 };
  private next = 0;
  private used = 0;
  constructor(
    private max: number,
    private send: typeof fetch = fetch,
    private interval = 1000,
    private signal = new AbortController().signal,
    private maxWait = 30000,
    private actionApi = false,
  ) {}
  private async get(
    provider: 'commons' | 'sparql' | 'action',
    params: Record<string, string>,
  ) {
    const base = {
      action: 'https://www.wikidata.org/w/api.php',
      commons: 'https://commons.wikimedia.org/w/api.php',
      sparql: 'https://query.wikidata.org/sparql',
    }[provider];
    const url = new URL(base);
    url.search = new URLSearchParams({
      format: 'json',
      ...(provider === 'sparql' ? {} : { maxlag: '5', formatversion: '2' }),
      ...params,
    }).toString();
    const attempts = this.maxWait > 30000 ? 8 : 3;
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (this.used >= this.max) throw Error('REQUEST_LIMIT');
      const wait =
        Math.max(this.next, this.cooldown.get(provider) ?? 0) - Date.now();
      if (wait > this.maxWait) throw Error('RETRY_LATER');
      if (wait > 0)
        await delay(wait, undefined, { signal: this.signal }).catch(() => {
          throw Error('INTERRUPTED');
        });
      if (this.signal.aborted) throw Error('INTERRUPTED');
      this.used++;
      this.requests[provider] = (this.requests[provider] ?? 0) + 1;
      if (attempt) this.requests.retries++;
      this.next = Date.now() + this.interval;
      let retry = 5000 * 2 ** attempt;
      let reason = 'NETWORK_ERROR',
        status = 0,
        retryAfterMs: number | null = null;
      let permanent = false;
      try {
        const res = await this.send(url, {
          headers: {
            'User-Agent': userAgent,
            Accept:
              provider === 'sparql'
                ? 'application/sparql-results+json'
                : 'application/json',
          },
          redirect: 'error',
          signal: AbortSignal.any([this.signal, AbortSignal.timeout(30000)]),
        });
        status = res.status;
        const header = res.headers.get('retry-after');
        if (header) {
          const ms = /^\d+$/.test(header)
            ? Number(header) * 1000
            : Date.parse(header) - Date.now();
          if (Number.isFinite(ms)) {
            retryAfterMs = Math.max(0, ms);
            retry = Math.max(retry, ms);
          }
        }
        if (res.ok) {
          const body = await readJson(res);
          const error = z
            .object({ error: z.object({ code: z.string() }) })
            .safeParse(body);
          if (!error.success) return body;
          const code = error.data.error.code;
          reason = /^[a-z0-9_-]{1,60}$/i.test(code)
            ? 'API_' + code.toUpperCase().replaceAll('-', '_')
            : 'API_ERROR';
          permanent = ![
            'maxlag',
            'ratelimited',
            'readonly',
            'timeout',
            'internal_api_error_DBConnectionError',
          ].includes(code);
        } else {
          reason = 'HTTP_' + status;
          permanent = status !== 429 && status !== 408 && status < 500;
          await res.body?.cancel();
        }
      } catch (e) {
        if (this.signal.aborted) throw Error('INTERRUPTED');
        if (e instanceof Error && e.message === 'RESPONSE_TOO_LARGE') {
          reason = e.message;
          permanent = true;
        } else if (e instanceof SyntaxError) reason = 'INVALID_JSON';
        else if (e instanceof Error && e.name === 'TimeoutError')
          reason = 'TIMEOUT';
        else if (e instanceof Error) {
          const cause = z
            .object({ code: z.string().regex(/^[A-Z_0-9]{1,40}$/) })
            .safeParse(e.cause);
          if (cause.success) reason = cause.data.code;
        }
      }
      console.error(
        JSON.stringify({
          provider,
          status,
          reason,
          retryAfterMs,
          attempt: attempt + 1,
          waitMs: permanent ? null : retry,
        }),
      );
      if (permanent) throw Error(reason);
      this.temporaryErrors++;
      this.retryAt = Date.now() + retry;
      this.cooldown.set(provider, this.retryAt);
      if (attempt + 1 === attempts) throw Error('RETRY_EXHAUSTED_' + reason);
    }
    throw Error('RETRY_EXHAUSTED');
  }
  async lookup(ids: string[]) {
    if (ids.length > 50 || !ids.every((id) => z.uuid().safeParse(id).success))
      throw Error('INVALID_BATCH');
    const query =
      'SELECT DISTINCT ?mbid ?item WHERE { VALUES ?mbid { ' +
      ids.map((id) => '"' + id + '"').join(' ') +
      ' } ?s ps:P434 ?mbid ; wikibase:rank ?rank . FILTER(?rank != wikibase:DeprecatedRank) ?item p:P434 ?s }';
    const rows = bindings.parse(await this.get('sparql', { query })).results
      .bindings;
    return rows.map((r) => ({
      mbid: r.mbid.value,
      qid: r.item.value.split('/').pop()!,
    }));
  }
  async entities(ids: string[], known?: Set<string>) {
    if (!ids.length || ids.length > 50) throw Error('INVALID_BATCH');
    if (!this.actionApi) return this.sparqlEntities(ids);
    const result = new Map<
      string,
      { mbids: string[]; images: { name: string; preferred: boolean }[] }
    >();
    const direct = known ? ids.filter((id) => known.has(id)) : ids;
    const discovered = known ? ids.filter((id) => !known.has(id)) : [];
    if (discovered.length)
      for (const [id, data] of await this.sparqlEntities(discovered))
        result.set(id, data);
    for (let i = 0; i < direct.length; i += 10) {
      const group = direct.slice(i, i + 10).map((id) => qid.parse(id));
      const body = await this.get('action', {
        action: 'wbgetentities',
        ids: group.join('|'),
        props: 'claims',
        redirects: 'no',
      });
      for (const [id, data] of actionFacts(body, group)) result.set(id, data);
    }
    return result;
  }
  async sparqlEntities(ids: string[]) {
    if (!ids.length || ids.length > 50) throw Error('INVALID_BATCH');
    const query =
      'SELECT ?item ?mbid ?image ?rank WHERE { VALUES ?item { ' +
      ids.map((id) => 'wd:' + qid.parse(id)).join(' ') +
      ' } ?item wikibase:statements ?count . OPTIONAL { ?item p:P434 ?s . ?s ps:P434 ?mbid ; wikibase:rank ?r . FILTER(?r != wikibase:DeprecatedRank) } OPTIONAL { ?item p:P18 ?p . ?p ps:P18 ?image ; wikibase:rank ?rank . FILTER(?rank != wikibase:DeprecatedRank) } }';
    return facts(await this.get('sparql', { query }));
  }
  async confirmsDepiction(id: string, name: string) {
    if (!isPhotoName(name)) return false;
    const body = await this.get('commons', {
      action: 'query',
      list: 'search',
      srnamespace: '6',
      srlimit: '10',
      srsearch: 'haswbstatement:P180=' + qid.parse(id),
    });
    const result = z
      .object({
        query: z.object({ search: z.array(z.object({ title: z.string() })) }),
      })
      .parse(body);
    return result.query.search.some((row) => row.title === 'File:' + name);
  }
  async photos(names: string[], smallCards: ReadonlySet<string> = new Set()) {
    const result = new Map<string, ReturnType<typeof photo>>();
    // Keep titles under the GET request length limit even for non-ASCII names.
    for (let i = 0; i < names.length;) {
      const group: string[] = [];
      while (i < names.length && group.length < 25) {
        if (
          group.length &&
          encodeURIComponent([...group, names[i]].join('|')).length > 4700
        )
          break;
        group.push(names[i++]);
      }
      const { query } = pages.parse(
        await this.get('commons', {
          action: 'query',
          prop: 'imageinfo',
          iiprop: 'url|size|mime|extmetadata',
          iiurlwidth: '1000',
          titles: group.map((n) => 'File:' + n).join('|'),
        }),
      );
      for (const name of group) {
        const title = 'File:' + name;
        const normalized =
          query.normalized?.find((n) => n.from === title)?.to ?? title;
        const page = query.pages.find((p) => p.title === normalized);
        if (!page) throw Error('INCOMPLETE_RESPONSE');
        if (
          !('missing' in page) &&
          !('invalid' in page) &&
          !Array.isArray(page.imageinfo)
        )
          throw Error('INVALID_IMAGEINFO');
        if (
          Array.isArray(page.imageinfo) &&
          page.imageinfo.some(
            (info: unknown) =>
              z.object({ thumberror: z.string() }).safeParse(info).success,
          )
        )
          throw Error('THUMBNAIL_ERROR');
        result.set(name, photo(page, smallCards.has(name)));
      }
    }
    return result;
  }
}
