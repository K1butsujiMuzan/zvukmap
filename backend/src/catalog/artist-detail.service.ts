import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { positiveInt32 } from '../map/pagination.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  catalogFacts,
  attribution,
  attributionSelect,
} from './catalog-cards.js';
import {
  linkResourceKinds,
  type ArtistDetail,
  type LinkResourceKind,
  type RelatedArtist,
} from './artist-detail.dto.js';
import { isPublicArtistLink, isPublicHttps } from './public-resource.js';

const publicIdentity = { id: true, name: true, kind: true } as const;
const resourceKinds: ReadonlySet<string> = new Set(linkResourceKinds);

function isLinkKind(kind: string): kind is LinkResourceKind {
  return resourceKinds.has(kind);
}

function identity(row: {
  id: number;
  name: string;
  kind: string | null;
}): RelatedArtist {
  return {
    ...row,
    id: String(row.id),
    kind: row.kind as RelatedArtist['kind'],
  };
}

@Injectable()
export class ArtistDetailService {
  constructor(private readonly prisma: PrismaService) {}

  detail(artistId: string): Promise<ArtistDetail> {
    const id = positiveInt32(artistId);
    return this.prisma.$transaction(
      async (tx) => {
        const row = await tx.artist.findUnique({
          where: { id },
          select: {
            ...publicIdentity,
            birthYear: true,
            deathYear: true,
            activeFromYear: true,
            activeToYear: true,
          },
        });
        if (!row) throw new NotFoundException('Artist not found');
        const {
          name,
          kind,
          birthYear,
          deathYear,
          activeFromYear,
          activeToYear,
        } = row;
        const [[facts], aliases, resources, members, groups] =
          await Promise.all([
            catalogFacts(tx, [
              { id, name, kind: kind as RelatedArtist['kind'] },
            ]),
            tx.artistAlias.findMany({
              where: { artistId: id },
              distinct: ['alias', 'locale'],
              orderBy: [
                { alias: 'asc' },
                { locale: 'asc' },
                { sourceCode: 'asc' },
              ],
              select: { alias: true, locale: true },
            }),
            tx.artistResource.findMany({
              where: { artistId: id },
              orderBy: [{ kind: 'asc' }, { sourceCode: 'asc' }, { uri: 'asc' }],
              select: {
                kind: true,
                uri: true,
                label: true,
                sourceCode: true,
                ...attributionSelect,
              },
            }),
            tx.artist.findMany({
              where: { memberships: { some: { groupId: id } }, kind: 'PERSON' },
              select: publicIdentity,
              orderBy: { id: 'asc' },
            }),
            tx.artist.findMany({
              where: { members: { some: { memberId: id } }, kind: 'GROUP' },
              select: publicIdentity,
              orderBy: { id: 'asc' },
            }),
          ]);
        const images: ArtistDetail['images'] = [];
        const links: ArtistDetail['links'] = [];
        for (const row of resources) {
          const { kind, rightsRef, uri, label, sourceCode } = row;
          const resource = { uri, label, sourceCode };
          if (
            kind === 'IMAGE' &&
            rightsRef?.trim() &&
            isPublicHttps(resource.uri)
          ) {
            images.push({
              ...resource,
              rightsRef,
              attribution: attribution(row),
            });
          }
          if (isLinkKind(kind) && isPublicArtistLink(resource.uri, kind)) {
            links.push({ ...resource, kind });
          }
        }
        return {
          ...facts,
          birthYear,
          deathYear,
          activeFromYear,
          activeToYear,
          aliases: aliases.map(({ alias, locale }) => ({
            name: alias,
            locale,
          })),
          images,
          links,
          members: members.map(identity),
          groups: groups.map(identity),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}
