import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AllowAnonymous } from '@thallesp/nestjs-better-auth';
import { CatalogQuery, CatalogResponse } from './catalog.dto.js';
import { CatalogService } from './catalog.service.js';
import { invalidListQuery, listTerritoryNotFound } from './list-errors.js';

@Controller('artists')
@ApiTags('Catalog')
@AllowAnonymous()
export class CatalogController {
  constructor(private readonly service: CatalogService) {}

  @Get()
  @ApiOperation({
    summary: 'List and search the local artist catalog',
    description:
      'Public, no session required. Repeat genreIds or artistKinds for alternatives within that filter. Different filters are combined with AND. Use map IDs from one territory hierarchy. Names sort by normalized name and ID. Popularity sorts known values by descending value and then ID, followed by unknown values in ID order.',
  })
  @ApiOkResponse({
    type: CatalogResponse,
    examples: {
      filtered: {
        summary: 'Result with includeTotal=true',
        value: {
          items: [
            {
              id: '123',
              name: 'Example Band',
              kind: 'GROUP',
              imageUrl: null,
              imageAttribution: null,
              disambiguation: null,
              genres: [],
              geography: [],
              popularity: [],
              links: [
                {
                  kind: 'MUSIC_LINK',
                  uri: 'https://example.org/music',
                  label: null,
                  sourceCode: 'example',
                },
              ],
            },
          ],
          nextCursor: null,
          totalCount: 1,
        },
      },
      empty: {
        summary: 'Empty result without a count',
        value: { items: [], nextCursor: null },
      },
    },
  })
  @ApiBadRequestResponse(invalidListQuery)
  @ApiNotFoundResponse(listTerritoryNotFound('Territory not found'))
  list(@Query() query: CatalogQuery): Promise<CatalogResponse> {
    return this.service.list(query);
  }
}
