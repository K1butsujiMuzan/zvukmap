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
  @ApiOperation({ summary: 'Find candidates by confirmed direct city links' })
  @ApiOkResponse({ type: TourPartnersResponse })
  partners(
    @Param() { id }: PartnerCityParams,
    @Query() query: PartnerQuery,
  ): Promise<TourPartnersResponse> {
    return this.service.partners(id, query);
  }
}
