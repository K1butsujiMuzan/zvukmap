import type { PlaybackKind } from './artist-music.dto.js';

export const playbackPlatforms = [
  'soundcloud',
  'yandex-music',
  'youtube',
  'apple-music',
  'spotify',
] as const;
export const embedPlatforms = ['soundcloud', 'yandex-music'] as const;
export const previewPlatforms = ['apple-music'] as const;

const videoId = '[A-Za-z0-9_-]{11}';
const numberId = '[1-9][0-9]{0,19}';
const soundcloudFlag = /^(?:true|false)$/u;

function publicUrl(input: string) {
  if (
    input.length > 2048 ||
    !/^https:\/\/[a-z0-9.-]+(?:\/|$)/iu.test(input) ||
    /[\s\\\p{Cc}]|\/\.{1,2}(?=\/|[?#]|$)/u.test(input)
  )
    return null;
  const url = URL.parse(input);
  return url && !url.pathname.includes('%') ? url : null;
}

function parameters(url: URL, allowed: Readonly<Record<string, RegExp>>) {
  const seen = new Set<string>();
  for (const [key, value] of url.searchParams) {
    if (
      /[^\x21-\x7e]/u.test(value) ||
      !Object.hasOwn(allowed, key) ||
      !allowed[key].test(value) ||
      seen.has(key)
    )
      return false;
    seen.add(key);
  }
  return true;
}

function youtube(kind: PlaybackKind, url: URL) {
  let id: string | undefined;
  if (kind === 'EXTERNAL_LINK') {
    if (url.hostname === 'youtu.be' && !url.search)
      id = new RegExp(`^/(${videoId})/?$`, 'u').exec(url.pathname)?.[1];
    if (
      ['www.youtube.com', 'youtube.com', 'm.youtube.com'].includes(
        url.hostname,
      ) &&
      url.pathname === '/watch' &&
      parameters(url, { v: new RegExp(`^${videoId}$`, 'u') })
    )
      id = url.searchParams.get('v') ?? undefined;
    if (id) return { id, uri: `https://www.youtube.com/watch?v=${id}` };
  }
  return null;
}

function yandex(kind: PlaybackKind, url: URL) {
  if (
    ![
      'music.yandex.ru',
      'music.yandex.by',
      'music.yandex.kz',
      'music.yandex.com',
    ].includes(url.hostname)
  )
    return null;
  const path = new RegExp(
    `^/(iframe/)?album/(${numberId})/track/(${numberId})/?$`,
    'u',
  );
  const match = path.exec(url.pathname);
  if (kind === 'EMBED' && !url.search) {
    const old =
      url.pathname === '/iframe/'
        ? new RegExp(`^#track/(${numberId})/(${numberId})$`, 'u').exec(url.hash)
        : null;
    const [album, id] =
      match?.[1] && !url.hash ? [match[2], match[3]] : [old?.[2], old?.[1]];
    if (album && id)
      return {
        id,
        uri: `https://music.yandex.ru/iframe/album/${album}/track/${id}`,
      };
  }
  if (
    kind === 'EXTERNAL_LINK' &&
    match &&
    !match[1] &&
    !url.hash &&
    parameters(url, { from: /^iframe$/u })
  )
    return {
      id: match[3],
      uri: `https://music.yandex.ru/album/${match[2]}/track/${match[3]}`,
    };
  return null;
}

function soundcloud(kind: PlaybackKind, url: URL) {
  if (
    kind === 'EXTERNAL_LINK' &&
    ['soundcloud.com', 'www.soundcloud.com'].includes(url.hostname) &&
    !url.search
  ) {
    const segments =
      /^\/([a-z0-9][a-z0-9_-]{0,127})\/([a-z0-9][a-z0-9_-]{0,127})\/?$/u.exec(
        url.pathname,
      );
    if (
      segments &&
      ![
        'discover',
        'search',
        'tags',
        'stations',
        'charts',
        'pages',
        'upload',
        'stream',
        'you',
      ].includes(segments[1]) &&
      ![
        'sets',
        'tracks',
        'albums',
        'popular-tracks',
        'reposts',
        'likes',
        'followers',
        'following',
        'spotlight',
      ].includes(segments[2])
    ) {
      const id = `${segments[1]}/${segments[2]}`;
      return { id, uri: `https://soundcloud.com/${id}` };
    }
  }
  if (
    kind === 'EMBED' &&
    url.hostname === 'w.soundcloud.com' &&
    url.pathname === '/player/' &&
    parameters(url, {
      url: /^https:\/\/api\.soundcloud\.com\/tracks\/[1-9][0-9]{0,19}$/u,
      visual: soundcloudFlag,
      show_artwork: soundcloudFlag,
      auto_play: /^false$/u,
    })
  ) {
    const track = url.searchParams.get('url');
    if (track) {
      const id = track.slice(track.lastIndexOf('/') + 1);
      return {
        id,
        uri: `https://w.soundcloud.com/player/?url=${encodeURIComponent(track)}`,
      };
    }
  }
  return null;
}

function apple(kind: PlaybackKind, url: URL) {
  if (
    kind === 'PREVIEW' &&
    url.hostname === 'audio-ssl.itunes.apple.com' &&
    !url.search &&
    /^\/itunes-assets\/AudioPreview[0-9]{1,6}\/v4\/(?:[a-f0-9]{2}\/){3}[a-f0-9-]{36}\/mzaf_[0-9]{1,24}\.(?:plus|std)\.aac\.p\.m4a$/u.test(
      url.pathname,
    )
  )
    return { id: url.href, uri: url.href };
  if (
    kind === 'EXTERNAL_LINK' &&
    url.hostname === 'music.apple.com' &&
    parameters(url, { i: new RegExp(`^${numberId}$`, 'u') })
  ) {
    const song = new RegExp(
      `^/([a-z]{2})/song/(?:[a-z0-9-]+/)?(${numberId})/?$`,
      'u',
    ).exec(url.pathname);
    if (song && !url.search)
      return {
        id: song[2],
        uri: `https://music.apple.com/${song[1]}/song/${song[2]}`,
      };
    const album = new RegExp(
      `^/([a-z]{2})/album/(?:[a-z0-9-]+/)?(${numberId})/?$`,
      'u',
    ).exec(url.pathname);
    const id = url.searchParams.get('i');
    if (album && id)
      return {
        id,
        uri: `https://music.apple.com/${album[1]}/album/${album[2]}?i=${id}`,
      };
  }
  return null;
}

export function normalizePlayback(
  platform: string,
  kind: string,
  raw: string,
): { id: string; uri: string; kind: PlaybackKind; namespace: string } | null {
  if (kind !== 'EXTERNAL_LINK' && kind !== 'EMBED' && kind !== 'PREVIEW')
    return null;
  const url = publicUrl(raw);
  if (
    !url ||
    (raw.includes('#') &&
      !(platform === 'yandex-music' && kind === 'EMBED' && url.hash))
  )
    return null;
  switch (platform) {
    case 'youtube': {
      const result = youtube(kind, url);
      return result && { ...result, kind, namespace: 'youtube_video_id' };
    }
    case 'yandex-music': {
      const result = yandex(kind, url);
      return result && { ...result, kind, namespace: 'yandex_track_id' };
    }
    case 'soundcloud': {
      const result = soundcloud(kind, url);
      return (
        result && {
          ...result,
          kind,
          namespace:
            kind === 'EMBED' ? 'soundcloud_track_id' : 'soundcloud_permalink',
        }
      );
    }
    case 'apple-music': {
      const result = apple(kind, url);
      return (
        result && {
          ...result,
          kind,
          namespace: kind === 'PREVIEW' ? 'apple_preview_url' : 'apple_song_id',
        }
      );
    }
    case 'spotify': {
      const id = /^\/track\/([a-zA-Z0-9]{22})\/?$/u.exec(url.pathname)?.[1];
      return kind === 'EXTERNAL_LINK' &&
        url.hostname === 'open.spotify.com' &&
        id &&
        !url.search
        ? {
            id,
            kind,
            uri: `https://open.spotify.com/track/${id}`,
            namespace: 'spotify_track_id',
          }
        : null;
    }
    default:
      return null;
  }
}
