import { z } from 'zod';
import { isPublicHttps } from '../../catalog/public-resource.js';

const pageSchema = z.object({
  title: z.string(),
  imageinfo: z
    .array(
      z.object({
        thumburl: z.string(),
        url: z.string().optional(),
        thumbwidth: z.number().min(500).max(1600),
        descriptionurl: z.string(),
        width: z.number().min(256),
        height: z.number().positive(),
        mime: z.enum(['image/jpeg', 'image/webp', 'image/png']),
        extmetadata: z.record(z.string(), z.object({ value: z.unknown() })),
      }),
    )
    .nonempty(),
});
function safeLink(raw: string) {
  const url = URL.parse(raw.startsWith('//') ? 'https:' + raw : raw);
  if (
    !url ||
    !isPublicHttps(url.href) ||
    url.port ||
    !url.hostname.includes('.') ||
    /^[\d.]+$/.test(url.hostname)
  )
    return '';
  return url.href;
}
// Keep credit links as plain text, never pass provider markup to clients.
export function clean(raw: unknown) {
  if (typeof raw !== 'string' || raw.length > 10000) return '';
  const links = new Set<string>();
  const text = raw
    .replace(/<(script|style|iframe|object)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(
      /<a\s[^>]*?\shref\s*=\s*["']([^"']+)["'][^>]*>|<a\s+href\s*=\s*["']([^"']+)["'][^>]*>/gi,
      (_, a: string, b: string) => {
        const url = safeLink((a || b).replaceAll('&amp;', '&'));
        if (url) links.add(url);
        return ' ';
      },
    )
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:nbsp|quot|apos|amp|#39);/g, (v) =>
      v === '&amp;' ? '&' : v === '&nbsp;' ? ' ' : v === '&quot;' ? '"' : "'",
    )
    .replace(/[\p{Cc}\p{Cf}<>]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (
    !text ||
    /(?:javascript|vbscript|data)\s*:|^(?:unknown(?: author)?|anonymous|n\/a|неизвестен)$/i.test(
      text,
    )
  )
    return '';
  return [text, ...links].join(' ');
}

function license(name: string, raw: string) {
  const match =
    /^CC (BY(?:-SA)?|0|Zero) (1\.0|2\.0|2\.5|3\.0|4\.0)(?: ([a-z]{2}))?$/i.exec(
      name
        .replace(/^CC0(?: 1\.0)?$/i, 'CC 0 1.0')
        .replace(/^CC Zero$/i, 'CC 0 1.0'),
    );
  let path: string;
  if (/^public domain$/i.test(name)) path = 'publicdomain/mark/1.0';
  else if (match) {
    const code = match[1].toLowerCase();
    if (code === '0' || code === 'zero') {
      if (match[2] !== '1.0' || match[3]) return null;
      path = 'publicdomain/zero/1.0';
    } else
      path =
        'licenses/' +
        code +
        '/' +
        match[2] +
        (match[3] ? '/' + match[3].toLowerCase() : '');
  } else return null;
  const canonical = 'https://creativecommons.org/' + path + '/';
  if (!raw && path.startsWith('publicdomain/')) return canonical;
  const normalized = raw
    .replace(/^http:/, 'https:')
    .replace(/\/deed\.en\/?$/, '/');
  return normalized.replace(/\/?$/, '/') === canonical ? canonical : null;
}

export function photo(page: unknown, smallCard = false) {
  const result = pageSchema.safeParse(page);
  if (!result.success) return { reason: 'missing_thumbnail' } as const;
  const {
    title,
    imageinfo: [info],
  } = result.data;
  const get = (key: string) => info.extmetadata[key]?.value;
  if (info.width < 500 && (!smallCard || info.height < 256))
    return { reason: 'missing_thumbnail' } as const;
  const uri = safeLink(
      info.thumbwidth > info.width ? (info.url ?? '') : info.thumburl,
    ),
    filePageUrl = safeLink(info.descriptionurl);
  if (
    !(
      uri.startsWith('https://upload.wikimedia.org/wikipedia/commons/') ||
      uri.startsWith('https://thumb.wikimedia.org/wikipedia/commons/thumb/')
    ) ||
    Buffer.byteLength(uri) > 2048 ||
    !filePageUrl.startsWith('https://commons.wikimedia.org/wiki/File:')
  )
    return { reason: 'invalid_url' } as const;
  const licenseName = clean(get('LicenseShortName'));
  const raw = get('LicenseUrl');
  const rightsRef = license(licenseName, typeof raw === 'string' ? raw : '');
  if (
    !rightsRef ||
    (raw !== undefined && typeof raw !== 'string') ||
    get('Restrictions') ||
    ![undefined, false, 'false', ''].some((v) => v === get('NonFree'))
  )
    return { reason: 'license' } as const;
  const author = clean(get('Artist')),
    label = clean(title.slice(5));
  const credits = ['Attribution', 'Credit', 'Permission', 'Copyright']
    .map((k) => get(k))
    .filter(Boolean);
  if (!author || !label || credits.some((v) => !clean(v)))
    return { reason: 'attribution' } as const;
  const attributionText = [
    ...new Set([
      label,
      author,
      ...credits.map(clean),
      licenseName,
      'Wikimedia Commons',
    ]),
  ].join(' · ');
  return {
    pixels: info.width * info.height,
    data: {
      author,
      label,
      filePageUrl,
      uri,
      licenseName,
      rightsRef,
      attributionText,
    },
  } as const;
}

export type Photo = Extract<
  ReturnType<typeof photo>,
  { data: unknown }
>['data'];
export function isPhotoName(name: string) {
  return (
    /\.(?:jpe?g|png|webp)$/i.test(name) &&
    !/[|<>#\p{Cc}]/u.test(name) &&
    !/(?:logo|album[ _-]?art|cover|poster|signature|caricature|illustration|silhouette|wordmark|autograph|discography|drawing|портрет работы|автограф|обложк|логотип|афиша)/i.test(
      name,
    )
  );
}
