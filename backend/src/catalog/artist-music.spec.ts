import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { artistTrackPagination } from './artist-track-pagination.js';
import { isPublicArtistLink, isPublicHttps } from './public-resource.js';

describe('artist track cursor', () => {
  it('resumes after track zero and allows a new page size', () => {
    const pagination = artistTrackPagination({ limit: '1' }, 12, 34);
    const first = { mediumPosition: 2, trackPosition: 0 };
    const second = { mediumPosition: 2, trackPosition: 1 };
    const result = pagination.finish([first, second]);
    expect(result.items).toEqual([first]);
    expect(result.nextCursor).toMatch(/^2\.0\./u);
    const next = artistTrackPagination(
      { cursor: result.nextCursor!, limit: '2' },
      12,
      34,
    );
    expect(next).toMatchObject({ ...first, take: 3 });
    expect(next.finish([second])).toEqual({
      items: [second],
      nextCursor: null,
    });
  });

  it('rejects another scope and out-of-range positions', () => {
    const page = artistTrackPagination({ limit: '1' }, 12, 34);
    const first = { mediumPosition: 1, trackPosition: 0 };
    const { nextCursor: cursor } = page.finish([
      first,
      { ...first, trackPosition: 1 },
    ]);
    expect(() => artistTrackPagination({ cursor: cursor! }, 13, 34)).toThrow(
      BadRequestException,
    );
    expect(() => artistTrackPagination({ cursor: cursor! }, 12, 35)).toThrow(
      BadRequestException,
    );
    expect(() =>
      artistTrackPagination(
        {
          cursor: cursor!.replace('1.0.', '1.2147483648.'),
        },
        12,
        34,
      ),
    ).toThrow(BadRequestException);
  });
});

describe('public resource URLs', () => {
  it('admits HTTPS without credentials and email for professional contacts', () => {
    expect(isPublicHttps('https://example.org/a')).toBe(true);
    expect(isPublicHttps('https://user:password@example.org/a')).toBe(false);
    expect(isPublicHttps('javascript:alert(1)')).toBe(false);
    expect(
      isPublicArtistLink('mailto:booking+artist@example.org', 'CONTACT'),
    ).toBe(true);
    expect(isPublicArtistLink('mailto:booking@example.org', 'SOCIAL')).toBe(
      false,
    );
    expect(
      isPublicArtistLink(
        'mailto:booking@example.org?bcc=other@example.org',
        'CONTACT',
      ),
    ).toBe(false);
  });
});
