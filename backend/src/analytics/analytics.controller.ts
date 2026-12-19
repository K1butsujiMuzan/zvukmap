import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AllowAnonymous } from '@thallesp/nestjs-better-auth';
import {
  CompareQuery,
  CompareResponse,
  OverviewQuery,
  OverviewResponse,
  RankingsQuery,
  RankingsResponse,
} from './analytics.dto.js';
import { AnalyticsService } from './analytics.service.js';

@Controller('analytics')
@ApiTags('Music Analytics')
@AllowAnonymous()
@ApiBadRequestResponse({ description: 'Invalid request' })
export class AnalyticsController {
  constructor(private readonly service: AnalyticsService) {}

  @Get('overview')
  @ApiOperation({
    summary: 'Summarize the observed catalog worldwide or within one territory',
    description:
      'Use areaKind and areaId together for a country, region or city. A territory includes itself and its confirmed descendants. Example: `?areaKind=country&areaId=RUS&artistKinds=GROUP&summaryGenreIds=rock&summaryGenreIds=jazz&includeGenreGeography=true`. Coverage metrics still describe all canonical genres of the selected artists. Explicit genre rows are ordered by count, then by code. A known requested genre with no observations in a nonempty slice has count and share zero. If the slice is empty, artistTypes, geography and genres are null. The worldwide artistCount is an exact local count, including zero.',
  })
  @ApiOkResponse({
    type: OverviewResponse,
    examples: {
      genreGeography: {
        summary: 'Requested genres with geography in a nonempty country slice',
        value: {
          artistCount: 2,
          artistTypes: { group: 2, person: 0, unknown: 0 },
          geography: {
            withConfirmedGeography: 2,
            withoutConfirmedGeography: 0,
            countries: 1,
            regions: 1,
            cities: 2,
          },
          genres: {
            distinctGenreCount: 1,
            taggedArtistCount: 1,
            coverageRatio: 0.5,
            items: [
              {
                id: 'rock',
                name: 'Rock',
                artistCount: 1,
                artistShare: 0.5,
                cityCount: 1,
                regionCount: 1,
              },
              {
                id: 'jazz',
                name: 'Jazz',
                artistCount: 0,
                artistShare: 0,
                cityCount: 0,
                regionCount: 0,
              },
            ],
          },
        },
      },
      unknownCoverage: {
        summary: 'Empty territorial slice with unknown coverage',
        value: {
          artistCount: null,
          artistTypes: null,
          geography: null,
          genres: null,
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'Invalid query, incomplete area pair or unknown genre ID',
  })
  @ApiNotFoundResponse({
    description: 'Territory not found at the requested level',
  })
  overview(@Query() query: OverviewQuery) {
    return this.service.overview(query);
  }

  @Get('rankings')
  @ApiOperation({
    summary: 'Rank territories by observed artists or genre diversity',
    description:
      'Use parentKind and parentId together. A country can scope regions or cities. A region can scope cities. Example: `?kind=city&parentKind=country&parentId=RUS&genreIds=rock&artistKinds=GROUP&metric=genres`. Only territories with observed artists after filtering are ranked. The genres metric counts all canonical genres of the selected artists.',
  })
  @ApiOkResponse({ type: RankingsResponse })
  @ApiNotFoundResponse({ description: 'Parent territory not found' })
  rankings(@Query() query: RankingsQuery) {
    return this.service.rankings(query);
  }

  @Get('compare')
  @ApiOperation({
    summary: 'Compare two to five territories at one level',
    description:
      'Repeat ids in display order. Apply the same genreIds and artistKinds to all territories. Example: `?kind=country&ids=RUS&ids=BRA&genreIds=rock&genreIds=jazz&artistKinds=GROUP`. The shared genre axis is the union of each territory’s top five genres after filtering artists. Shares use all selected artists in each territory. Genres can overlap. An empty territorial slice has null counts and shares. In a nonempty slice an unobserved genre has count and share zero.',
  })
  @ApiOkResponse({
    type: CompareResponse,
    examples: {
      filtered: {
        summary: 'One observed territory and one with unknown coverage',
        value: {
          kind: 'country',
          genreAxis: [{ id: 'rock', name: 'Rock' }],
          items: [
            {
              area: { id: 'RUS', name: 'Russia' },
              artistCount: 1,
              artistTypes: { group: 1, person: 0, unknown: 0 },
              artistTypeShares: { group: 1, person: 0, unknown: 0 },
              genres: {
                distinctGenreCount: 1,
                taggedArtistCount: 1,
                coverageRatio: 1,
                items: [{ id: 'rock', name: 'Rock', artistCount: 1 }],
              },
              genreSeries: [{ artistCount: 1, artistShare: 1 }],
            },
            {
              area: { id: 'BRA', name: 'Brazil' },
              artistCount: null,
              artistTypes: null,
              artistTypeShares: null,
              genres: null,
              genreSeries: [{ artistCount: null, artistShare: null }],
            },
          ],
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'Invalid query, duplicate territory IDs or unknown genre ID',
  })
  @ApiNotFoundResponse({
    description: 'Territory not found at the requested level',
  })
  compare(@Query() query: CompareQuery) {
    return this.service.compare(query);
  }
}
