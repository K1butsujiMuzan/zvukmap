import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AllowAnonymous } from '@thallesp/nestjs-better-auth';
import {
  AreaReference,
  AreasQuery,
  AreasResponse,
  ArtistGeographyResponse,
  ArtistReference,
  CountsQuery,
  CountsResponse,
  GenresResponse,
  PageQuery,
} from './map.dto.js';
import { MapService } from './map.service.js';
import {
  PassportChildrenQuery,
  PassportChildrenResponse,
  PassportQuery,
  PassportResponse,
} from './passport.dto.js';
import {
  TerritoryRecordingsQuery,
  TerritoryRecordingsResponse,
} from './territory-recordings.dto.js';

@Controller()
@ApiTags('Music Map')
@AllowAnonymous()
@ApiBadRequestResponse({ description: 'Invalid request' })
export class MapController {
  constructor(private readonly service: MapService) {}

  @Get('geography/areas')
  @ApiOperation({ summary: 'List territories at one map level' })
  @ApiOkResponse({ type: AreasResponse })
  areas(@Query() query: AreasQuery) {
    return this.service.areas(query);
  }

  @Get('geography/areas/:kind/:id/children')
  @ApiOperation({
    summary: 'List immediate children of a territory',
    description:
      'A country returns regions and cities without a region. A region returns its cities. A city has an empty list.',
  })
  @ApiOkResponse({ type: AreasResponse })
  @ApiNotFoundResponse({ description: 'Territory not found' })
  children(@Param() area: AreaReference, @Query() query: PageQuery) {
    return this.service.children(area, query);
  }

  @Get('geography/areas/:kind/:id/passport')
  @ApiOperation({
    summary: 'Get the music passport of a territory',
    description:
      'Provide sourceCode, platform and metricCode together to request a popularity ranking. popularArtists is null without a metric or matching observations.',
  })
  @ApiOkResponse({ type: PassportResponse })
  @ApiNotFoundResponse({ description: 'Territory not found' })
  passport(@Param() area: AreaReference, @Query() query: PassportQuery) {
    return this.service.passport(area, query);
  }

  @Get('geography/areas/:kind/:id/recordings')
  @ApiOperation({
    summary: 'List recordings with playable options for a territory',
  })
  @ApiOkResponse({ type: TerritoryRecordingsResponse })
  @ApiNotFoundResponse({ description: 'Territory not found' })
  recordings(
    @Param() area: AreaReference,
    @Query() query: TerritoryRecordingsQuery,
  ) {
    return this.service.recordings(area, query);
  }

  @Get('geography/areas/:kind/:id/passport/children')
  @ApiOperation({ summary: 'Rank immediate children by known artist count' })
  @ApiOkResponse({ type: PassportChildrenResponse })
  @ApiNotFoundResponse({ description: 'Territory not found' })
  passportChildren(
    @Param() area: AreaReference,
    @Query() query: PassportChildrenQuery,
  ) {
    return this.service.passportChildren(area, query);
  }

  @Get('map/artist-counts')
  @ApiOperation({
    summary: 'List unique known artist counts by territory',
    description:
      'Counts include confirmed artists linked directly or through descendants. With a country parent and kind=city, the result includes all cities in that country. Match items to map features by kind and id.',
  })
  @ApiOkResponse({ type: CountsResponse })
  @ApiNotFoundResponse({ description: 'Parent territory not found' })
  counts(@Query() query: CountsQuery) {
    return this.service.counts(query);
  }

  @Get('artists/:artistId/geography')
  @ApiOperation({ summary: 'List confirmed geographic links of an artist' })
  @ApiOkResponse({ type: ArtistGeographyResponse })
  @ApiNotFoundResponse({ description: 'Artist not found' })
  artistGeography(@Param() { artistId }: ArtistReference) {
    return this.service.artistGeography(artistId);
  }

  @Get('genres')
  @ApiOperation({ summary: 'List canonical genres for map filters' })
  @ApiOkResponse({ type: GenresResponse })
  genres(@Query() query: PageQuery) {
    return this.service.genres(query);
  }
}
