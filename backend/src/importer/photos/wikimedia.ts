import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import { photo, isPhotoName } from './commons.js';

const userAgent = 'MusicMap/1.0 (https://github.com/K1butsujiMuzan/zvukmap)';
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

export class Wikimedia {
  requests = { commons: 0, sparql: 0, retries: 0 };
  private next = 0;
  private used = 0;
  constructor(
    private max: number,
    private send: typeof fetch = fetch,
  ) {}
  private async get(
    provider: 'commons' | 'sparql',
    params: Record<string, string>,
  ) {
    const base = {
      commons: 'https://commons.wikimedia.org/w/api.php',
      sparql: 'https://query.wikidata.org/sparql',
    }[provider];
    const url = new URL(base);
    url.search = new URLSearchParams({
      format: 'json',
      ...(provider === 'sparql' ? {} : { maxlag: '5', formatversion: '2' }),
      ...params,
    }).toString();
    for (let attempt = 0; attempt < 3; attempt++) {
      if (this.used >= this.max) throw Error('REQUEST_LIMIT');
      if (this.next - Date.now() > 30000) throw Error('RETRY_LATER');
      await delay(Math.max(0, this.next - Date.now()));
      this.used++;
      this.requests[provider]++;
      if (attempt) this.requests.retries++;
      this.next = Date.now() + 1000;
      let retry = 2000 * 2 ** attempt;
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
          signal: AbortSignal.timeout(15000),
        });
        const header = res.headers.get('retry-after');
        if (header) {
          const ms = /^\d+$/.test(header)
            ? Number(header) * 1000
            : Date.parse(header) - Date.now();
          if (!Number.isNaN(ms)) retry = Math.max(retry, ms);
        }
        if (res.ok) {
          const body: unknown = await res.json();
          const error = z
            .object({ error: z.object({ code: z.string() }) })
            .safeParse(body);
          if (!error.success) return body;
          if (
            !['maxlag', 'ratelimited', 'readonly'].includes(
              error.data.error.code,
            )
          )
            throw Error('API_ERROR');
        } else {
          await res.body?.cancel();
          if (res.status !== 429 && res.status !== 408 && res.status < 500)
            throw Error('HTTP_' + res.status);
        }
      } catch (e) {
        if (e instanceof Error && /^(HTTP_|API_ERROR)/.test(e.message)) throw e;
        if (attempt === 2)
          throw Error(
            e instanceof SyntaxError ? 'INVALID_JSON' : 'NETWORK_ERROR',
          );
      }
      this.next = Date.now() + retry;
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
  async entities(ids: string[]) {
    if (!ids.length || ids.length > 50) throw Error('INVALID_BATCH');
    const query =
      'SELECT ?item ?mbid ?image ?rank WHERE { VALUES ?item { ' +
      ids.map((id) => 'wd:' + qid.parse(id)).join(' ') +
      ' } ?item wikibase:statements ?count . OPTIONAL { ?item p:P434 ?s . ?s ps:P434 ?mbid ; wikibase:rank ?r . FILTER(?r != wikibase:DeprecatedRank) } OPTIONAL { ?item p:P18 ?p . ?p ps:P18 ?image ; wikibase:rank ?rank . FILTER(?rank != wikibase:DeprecatedRank) } }';
    return facts(await this.get('sparql', { query }));
  }
  async photos(names: string[]) {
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
          iiurlwidth: '500',
          titles: group.map((n) => 'File:' + n).join('|'),
        }),
      );
      for (const name of group) {
        const title = 'File:' + name;
        const normalized =
          query.normalized?.find((n) => n.from === title)?.to ?? title;
        result.set(
          name,
          photo(query.pages.find((p) => p.title === normalized)),
        );
      }
    }
    return result;
  }
}
