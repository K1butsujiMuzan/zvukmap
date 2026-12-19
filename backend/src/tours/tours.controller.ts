import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AllowAnonymous } from '@thallesp/nestjs-better-auth';
import {
  invalidListQuery,
  listTerritoryNotFound,
} from '../catalog/list-errors.js';
import {
  PartnerCityParams,
  PartnerQuery,
  TourCitiesNotFound,
  TourPartnersResponse,
  TourPreviewRequest,
  TourPreviewResponse,
} from './tours.dto.js';
import { ToursService } from './tours.service.js';

@Controller('tours')
@ApiTags('Tour Management')
@AllowAnonymous()
@ApiBadRequestResponse({ description: 'Invalid request, filter or cursor' })
@ApiNotFoundResponse({ description: 'City not found' })
export class ToursController {
  constructor(private readonly service: ToursService) {}

  @Post('preview')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Preview ordered map stops with local music summaries',
  })
  @ApiOkResponse({ type: TourPreviewResponse })
  @ApiNotFoundResponse({ type: TourCitiesNotFound })
  preview(@Body() request: TourPreviewRequest): Promise<TourPreviewResponse> {
    return this.service.preview(request.cityIds);
  }

  @Get('cities/:id/partners')
  @ApiOperation({
    summary: 'Find candidates by confirmed direct city links',
    description:
      'Public, no session required. Repeat genreIds or artistKinds for alternatives within that filter. Different filters are combined with AND. Primary candidates come first, then additional candidates, each in increasing artist ID order. Keep the city and filters fixed when following nextCursor.',
  })
  @ApiOkResponse({
    type: TourPartnersResponse,
    examples: {
      filtered: {
        summary: 'Public professional contact with includeTotal=true',
        value: {
          items: [
            {
              id: '123',
              name: 'Example Band',
              kind: 'GROUP',
              cityMatch: 'primary',
              cityLinkTypes: ['BASED_IN'],
              genres: [],
              links: [
                {
                  kind: 'CONTACT',
                  uri: 'mailto:booking@example.org',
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
        summary: 'Empty result with includeTotal=true',
        value: { items: [], nextCursor: null, totalCount: 0 },
      },
    },
  })
  @ApiBadRequestResponse(invalidListQuery)
  @ApiNotFoundResponse(listTerritoryNotFound('City not found'))
  partners(
    @Param() { id }: PartnerCityParams,
    @Query() query: PartnerQuery,
  ): Promise<TourPartnersResponse> {
    return this.service.partners(id, query);
  }
}
