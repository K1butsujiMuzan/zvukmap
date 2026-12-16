import { Links } from './identity.js';
import { clean, photo } from './commons.js';
import { facts, Wikimedia } from './wikimedia.js';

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
