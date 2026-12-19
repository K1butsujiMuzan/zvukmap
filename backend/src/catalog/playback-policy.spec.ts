import { describe, expect, it } from 'vitest';
import { normalizePlayback } from './playback-policy.js';

describe('recording playback policy', () => {
  it.each([
    [
      'youtube',
      'EXTERNAL_LINK',
      'https://youtu.be/aaaaaaaaaaa',
      'https://www.youtube.com/watch?v=aaaaaaaaaaa',
    ],
    [
      'yandex-music',
      'EMBED',
      'https://music.yandex.ru/iframe/#track/42/7',
      'https://music.yandex.ru/iframe/album/7/track/42',
    ],
    [
      'yandex-music',
      'EXTERNAL_LINK',
      'https://music.yandex.kz/album/7/track/42?from=iframe',
      'https://music.yandex.ru/album/7/track/42',
    ],
    [
      'soundcloud',
      'EXTERNAL_LINK',
      'https://www.soundcloud.com/band/song/',
      'https://soundcloud.com/band/song',
    ],
    [
      'soundcloud',
      'EMBED',
      'https://w.soundcloud.com/player/?visual=true&url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F123',
      'https://w.soundcloud.com/player/?url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F123',
    ],
  ])('normalizes %s %s', (platform, kind, input, uri) => {
    expect(normalizePlayback(platform, kind, input)?.uri).toBe(uri);
  });

  it.each([
    ['unknown', 'EXTERNAL_LINK', 'https://www.youtube.com/watch?v=aaaaaaaaaaa'],
    [
      'youtube',
      'EMBED',
      'https://www.youtube.com.evil.example/embed/aaaaaaaaaaa',
    ],
    ['youtube', 'EMBED', 'https://www.youtube.com:443/embed/aaaaaaaaaaa'],
    ['youtube', 'EMBED', 'http://www.youtube.com/embed/aaaaaaaaaaa'],
    ['youtube', 'EMBED', 'https://www.youtube.com/embed/aaaaaaaaaaa'],
    ['youtube', 'EMBED', 'https://www.youtube-nocookie.com/embed/aaaaaaaaaaa'],
    [
      'youtube',
      'EMBED',
      '<iframe src="https://www.youtube.com/embed/aaaaaaaaaaa">',
    ],
    [
      'youtube',
      'EMBED',
      'https://www.youtube.com/embed/aaaaaaaaaaa?autoplay=1',
    ],
    ['youtube', 'EMBED', 'https://www.youtube.com/embed/../embed/aaaaaaaaaaa'],
    [
      'youtube',
      'EXTERNAL_LINK',
      'https://www.youtube.com/watch?v=aaaaaaaaaaa&v=bbbbbbbbbbb',
    ],
    [
      'youtube',
      'EXTERNAL_LINK',
      'https://www.youtube.com/playlist?list=aaaaaaaaaaa',
    ],
    ['yandex-music', 'EXTERNAL_LINK', 'https://music.yandex.ru/album/7'],
    ['soundcloud', 'EXTERNAL_LINK', 'https://soundcloud.com/band'],
    ['soundcloud', 'EXTERNAL_LINK', 'https://soundcloud.com/band/sets'],
    [
      'soundcloud',
      'EXTERNAL_LINK',
      'https://soundcloud.com/band/song?secret_token=anything',
    ],
    [
      'soundcloud',
      'EMBED',
      'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/playlists/123',
    ],
    [
      'soundcloud',
      'EMBED',
      'https://w.soundcloud.com/player/?url=https://evil.example/track/123',
    ],
    [
      'soundcloud',
      'EMBED',
      'https://w.soundcloud.com/player/?url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F123%3Fsecret_token%3Dforbidden',
    ],
    [
      'spotify',
      'EXTERNAL_LINK',
      'https://open.spotify.com/artist/1234567890123456789012',
    ],
    [
      'apple-music',
      'PREVIEW',
      'https://audio-ssl.itunes.apple.com/itunes-assets/test.m4a',
    ],
  ])('rejects unsupported %s %s target %s', (platform, kind, uri) => {
    expect(normalizePlayback(platform, kind, uri)).toBeNull();
  });
});
