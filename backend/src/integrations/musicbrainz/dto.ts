import { z } from 'zod';

export const mbidSchema = z.guid().transform((id) => id.toLowerCase());
const name = z.string().trim().min(1);
const optionalText = z.string().nullish();
const count = z.int().nonnegative();

const alias = z.object({
  name,
  'sort-name': optionalText,
  locale: optionalText,
  type: optionalText,
  primary: z.boolean().nullish(),
});

const areaReference = z.object({
  id: mbidSchema.nullish(),
  name: optionalText,
  type: optionalText,
  disambiguation: optionalText,
  'iso-3166-1-codes': z.array(z.string()).nullish(),
  'iso-3166-2-codes': z.array(z.string()).nullish(),
  'iso-3166-3-codes': z.array(z.string()).nullish(),
});

const lifeSpan = z.object({
  begin: optionalText,
  end: optionalText,
  ended: z.boolean().nullish(),
});

const term = z.object({ name, count: z.int().nullish() });
const genre = term.extend({
  id: mbidSchema.nullish(),
  disambiguation: optionalText,
});

const relation = lifeSpan.extend({
  type: optionalText,
  'type-id': mbidSchema.nullish(),
  'target-type': optionalText,
  direction: optionalText,
  attributes: z.array(z.string()).nullish(),
  'attribute-ids': z.record(z.string(), mbidSchema).nullish(),
  'attribute-values': z.record(z.string(), z.string()).nullish(),
  'source-credit': optionalText,
  'target-credit': optionalText,
  artist: z
    .object({
      id: mbidSchema.nullish(),
      name: optionalText,
      type: optionalText,
    })
    .nullish(),
  area: areaReference.nullish(),
  url: z
    .object({ id: mbidSchema.nullish(), resource: z.url().nullish() })
    .nullish(),
});

export const artistSchema = z.object({
  id: mbidSchema,
  name,
  'sort-name': optionalText,
  type: optionalText,
  disambiguation: optionalText,
  country: optionalText,
  area: areaReference.nullish(),
  'begin-area': areaReference.nullish(),
  'end-area': areaReference.nullish(),
  'life-span': lifeSpan.nullish(),
  aliases: z.array(alias).nullish(),
  genres: z.array(genre).nullish(),
  tags: z.array(term).nullish(),
  relations: z.array(relation).nullish(),
});

export const areaSchema = areaReference.extend({
  id: mbidSchema,
  name,
  aliases: z.array(alias).nullish(),
  'life-span': lifeSpan.nullish(),
  relations: z.array(relation).nullish(),
});

export const artistSearchSchema = z.object({
  count,
  offset: count,
  artists: z.array(artistSchema),
});

export const genrePageSchema = z.object({
  'genre-count': count,
  'genre-offset': count,
  genres: z.array(genre.extend({ id: mbidSchema })),
});

export type ArtistDto = z.infer<typeof artistSchema>;
export type AreaDto = z.infer<typeof areaSchema>;
export type AreaReferenceDto = z.infer<typeof areaReference>;
export type AliasDto = z.infer<typeof alias>;
export type LifeSpanDto = z.infer<typeof lifeSpan>;
export type RelationDto = z.infer<typeof relation>;
export type GenreDto = z.infer<typeof genre>;
