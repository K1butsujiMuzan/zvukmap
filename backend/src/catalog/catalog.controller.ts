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

@Controller('artists')
@ApiTags('Catalog')
@AllowAnonymous()
export class CatalogController {
  constructor(private readonly service: CatalogService) {}

  @Get()
  @ApiOperation({ summary: 'List and search the local artist catalog' })
  @ApiOkResponse({ type: CatalogResponse })
  @ApiBadRequestResponse({ description: 'Invalid query, filter or cursor' })
  @ApiNotFoundResponse({ description: 'Territory not found' })
  list(@Query() query: CatalogQuery): Promise<CatalogResponse> {
    return this.service.list(query);
  }
}
