export const lifeDateRulesVersion = 'mb-artist-life-dates-1';

type LifeSpan = {
  begin?: string | null;
  end?: string | null;
  ended?: boolean | null;
};
export type LifeYears = { birthYear: number | null; deathYear: number | null };
export type ArtistYears = LifeYears & {
  activeFromYear: number | null;
  activeToYear: number | null;
};

function readYear(value: string) {
  const parts = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(value);
  if (!parts) return null;
  const year = Number(parts[1]);
  const month = parts[2] === undefined ? 1 : Number(parts[2]);
  const day = parts[3] === undefined ? 1 : Number(parts[3]);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return year > 0 &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? year
    : null;
}

export function personLifeYears(
  span: LifeSpan | null | undefined,
  asOfYear: number,
) {
  const birthYear = span?.begin ? readYear(span.begin) : null;
  const deathYear = span?.end ? readYear(span.end) : null;
  if (
    (span?.begin && birthYear === null) ||
    (span?.end && deathYear === null) ||
    (birthYear !== null && birthYear > asOfYear) ||
    (deathYear !== null && (deathYear > asOfYear || span?.ended === false)) ||
    (birthYear !== null && deathYear !== null && birthYear > deathYear)
  )
    return null;
  return { birthYear, deathYear };
}

export function missingLifeYears(current: ArtistYears, offered: LifeYears) {
  const { activeFromYear, activeToYear } = current;
  if (
    (current.birthYear !== null &&
      offered.birthYear !== null &&
      current.birthYear !== offered.birthYear) ||
    (current.deathYear !== null &&
      offered.deathYear !== null &&
      current.deathYear !== offered.deathYear)
  )
    return null;
  const birthYear = current.birthYear ?? offered.birthYear;
  const deathYear = current.deathYear ?? offered.deathYear;
  const pairs = [
    [birthYear, deathYear],
    [activeFromYear, activeToYear],
    [birthYear, activeFromYear],
    [birthYear, activeToYear],
    [activeFromYear, deathYear],
    [activeToYear, deathYear],
  ] as const;
  if (
    [birthYear, deathYear, activeFromYear, activeToYear].some(
      (year) => year !== null && year <= 0,
    ) ||
    pairs.some(([begin, end]) => begin !== null && end !== null && begin > end)
  )
    return null;
  return { birthYear, deathYear };
}
