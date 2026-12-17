import { missingLifeYears, personLifeYears } from './life-dates.js';

describe('MusicBrainz person life years', () => {
  it('accepts year, partial and calendar dates, without inferring an end', () => {
    expect(
      personLifeYears({ begin: '1685-03', end: '1750-07-28' }, 2026),
    ).toEqual({ birthYear: 1685, deathYear: 1750 });
    expect(personLifeYears({ begin: '1800', ended: true }, 2026)).toEqual({
      birthYear: 1800,
      deathYear: null,
    });
    expect(
      personLifeYears({ begin: '1600-02-29', ended: false }, 2026),
    ).toEqual({ birthYear: 1600, deathYear: null });
  });

  it.each([
    { begin: '1700-02-29' },
    { begin: '0000' },
    { begin: '1900-00' },
    { begin: '1900-01-00' },
    { end: '1800', ended: false },
    { begin: '1860', end: '1859' },
    { end: '2099' },
  ])('rejects invalid or contradictory dates %o', (span) => {
    expect(personLifeYears(span, 2026)).toBeNull();
  });

  it('fills only gaps in a consistent timeline', () => {
    const saved = {
      birthYear: 1900,
      deathYear: null,
      activeFromYear: 1920,
      activeToYear: 1940,
    };
    expect(
      missingLifeYears(saved, { birthYear: null, deathYear: 1949 }),
    ).toEqual({ birthYear: 1900, deathYear: 1949 });
    expect(
      missingLifeYears(saved, { birthYear: 1901, deathYear: 1949 }),
    ).toBeNull();
    expect(
      missingLifeYears(saved, { birthYear: 1900, deathYear: 1930 }),
    ).toBeNull();
  });
});
