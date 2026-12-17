import { Links } from './identity.js';
import { clean, photo } from './commons.js';
import { actionFacts, facts, Wikimedia } from './wikimedia.js';

vi.mock('node:timers/promises', () => ({
  setTimeout: (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms)),
}));

const page = (
  license = 'CC BY-SA 4.0',
  url = 'https://creativecommons.org/licenses/by-sa/4.0/',
  author = 'A',
) => ({
  title: 'File:Portrait.jpg',
  imageinfo: [
    {
      thumburl:
        'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/aa/a.jpg/500px-a.jpg',
      thumbwidth: 500,
      width: 1200,
      height: 1800,
      mime: 'image/jpeg',
      descriptionurl: 'https://commons.wikimedia.org/wiki/File:Portrait.jpg',
      extmetadata: {
        Artist: { value: author },
        Credit: { value: 'Original' },
        LicenseShortName: { value: license },
        LicenseUrl: { value: url },
      },
    },
  ],
});
it('accepts only matching official deed links and preserves attribution checks', () => {
  const cc = 'https://creativecommons.org/';
  const url = cc + 'licenses/by-sa/3.0/nl/deed.en';
  expect(photo(page('CC BY-SA 3.0 nl', url)).data?.rightsRef).toBe(
    cc + 'licenses/by-sa/3.0/nl/',
  );
  expect(
    photo(
      page('CC0', 'http://creativecommons.org/publicdomain/zero/1.0/deed.en'),
    ).data?.rightsRef,
  ).toBe(cc + 'publicdomain/zero/1.0/');
  expect(photo(page('CC BY-SA 3.0 nl', url, '')).data).toBeUndefined();
  for (const bad of [
    url + '?x',
    url + '.html',
    url.replace('.org', '.org.example'),
    url.replace('3.0', '4.0'),
  ])
    expect(photo(page('CC BY-SA 3.0 nl', bad)).reason).toBe('license');
});
it('uses original pixels for a reviewed small card only', () => {
  const file = page();
  const url = 'https://upload.wikimedia.org/wikipedia/commons/a/aa/a.jpg';
  Object.assign(file.imageinfo[0], { width: 367, height: 300, url });
  expect(photo(file).data).toBeUndefined();
  expect(photo(file, true).data?.uri).toBe(url);
  Object.assign(file.imageinfo[0], { url: 'https://example.org/a.jpg' });
  expect(photo(file, true).data).toBeUndefined();
});
it('requires a one-to-one relationship in both directions', () => {
  const links = new Links();
  links.add('a', 'Q1');
  links.add('a', 'Q1');
  expect(links.resolve('a')).toBe('Q1');
  links.add('b', 'Q1');
  expect(links.resolve('a')).toBe('multiple_mbids');
  links.add('b', 'Q2');
  expect(links.resolve('b')).toBe('multiple_qids');
  expect(links.resolve('c')).toBe('unmatched');
});
it('distinguishes a missing image and rejects logos and covers', () => {
  const item = { value: 'http://www.wikidata.org/entity/Q42' };
  const images = ['Cover.jpg', 'Logo.png', 'Photo.jpg'].map((name) => ({
    item,
    image: {
      value: 'http://commons.wikimedia.org/wiki/Special:FilePath/' + name,
    },
  }));
  expect(
    facts({ results: { bindings: [{ item }] } }).get('Q42')?.images,
  ).toEqual([]);
  expect(facts({ results: { bindings: images } }).get('Q42')?.images).toEqual([
    { name: 'Photo.jpg', preferred: false },
  ]);
});
it('keeps safe links and strips active content', () => {
  expect(
    clean(
      '<a href="https://example.org/a" onclick="bad()">Credit</a><script>alert()</script><a href="javascript:bad()">X</a>',
    ),
  ).toBe('Credit X https://example.org/a');
});
it('accepts known licenses with consistent evidence', () => {
  expect(photo(page()).data?.licenseName).toBe('CC BY-SA 4.0');
  expect(
    photo(page('CC BY 3.0', 'http://creativecommons.org/licenses/by/3.0/'))
      .data,
  ).toBeDefined();
  expect(photo(page('CC0', '')).data?.rightsRef).toContain('zero/1.0');
  expect(photo(page('Public domain', '')).data?.rightsRef).toContain(
    'mark/1.0',
  );
});
it('rejects missing credits, rights mismatches and invalid responses', () => {
  expect(photo(page(undefined, undefined, '<script>x()</script>')).reason).toBe(
    'attribution',
  );
  expect(photo(page('CC BY-NC 4.0')).reason).toBe('license');
  expect(photo(page('CC BY 4.0')).reason).toBe('license');
  expect(photo(page(undefined, '')).reason).toBe('license');
  expect(photo({}).reason).toBe('missing_thumbnail');
});
it('caps batches and counts retries against the request budget', async () => {
  const send = vi.fn(
    async () =>
      new Response(null, { status: 429, headers: { 'Retry-After': '60' } }),
  );
  const api = new Wikimedia(1, send);
  await expect(api.entities(Array<string>(51).fill('Q1'))).rejects.toThrow(
    'INVALID_BATCH',
  );
  await expect(api.entities(['Q1'])).rejects.toThrow('REQUEST_LIMIT');
  expect(send).toHaveBeenCalledTimes(1);
  await expect(new Wikimedia(3, send).entities(['Q1'])).rejects.toThrow(
    'RETRY_LATER',
  );
});

it('validates Action claims and never treats incomplete entities as missing photos', () => {
  const claim = (value: string, rank = 'normal') => ({
    rank,
    mainsnak: { snaktype: 'value', datavalue: { value } },
  });
  const claims = {
    P434: [claim('a'), claim('b', 'deprecated')],
    P18: [claim('Cover.jpg'), claim('Portrait.jpg', 'preferred')],
  };
  expect(
    actionFacts({ entities: { Q1: { id: 'Q1', claims } } }, ['Q1']).get('Q1'),
  ).toEqual({
    mbids: ['a'],
    images: [{ name: 'Portrait.jpg', preferred: true }],
  });
  expect(() => actionFacts({ entities: {} }, ['Q1'])).toThrow();
  expect(() =>
    actionFacts({ entities: { Q1: { id: 'Q2', claims } } }, ['Q1']),
  ).toThrow();
});

it('honours HTTP-date Retry-After, retries maxlag and counts every attempt', async () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 429,
          headers: { 'retry-after': 'Thu, 01 Jan 2026 00:01:00 GMT' },
        }),
      )
      .mockResolvedValueOnce(Response.json({ error: { code: 'maxlag' } }))
      .mockResolvedValueOnce(
        Response.json({ entities: { Q1: { id: 'Q1', claims: {} } } }),
      );
    const api = new Wikimedia(3, send, 1000, undefined, 3600000, true);
    const response = api.entities(['Q1']);
    await vi.advanceTimersByTimeAsync(59999);
    expect(send).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10001);
    expect((await response).get('Q1')?.images).toEqual([]);
    expect(api.temporaryErrors).toBe(2);
    expect(api.count).toBe(3);
  } finally {
    vi.useRealTimers();
  }
});

it('does not retry a permanent HTTP error', async () => {
  const api = new Wikimedia(
    10,
    async () => new Response(null, { status: 403 }),
  );
  await expect(api.entities(['Q1'])).rejects.toThrow('HTTP_403');
  expect(api.count).toBe(1);
});
