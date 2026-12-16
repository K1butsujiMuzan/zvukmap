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
  @ApiOperation({ summary: 'Summarize the observed international catalog' })
  @ApiOkResponse({ type: OverviewResponse })
  overview() {
    return this.service.overview();
  }

  @Get('rankings')
  @ApiOperation({
    summary: 'Rank territories by observed artists or genre diversity',
  })
  @ApiOkResponse({ type: RankingsResponse })
  @ApiNotFoundResponse({ description: 'Parent territory not found' })
  rankings(@Query() query: RankingsQuery) {
    return this.service.rankings(query);
  }

  @Get('compare')
  @ApiOperation({ summary: 'Compare two to five territories at one level' })
  @ApiOkResponse({ type: CompareResponse })
  @ApiNotFoundResponse({
    description: 'Territory not found at the requested level',
  })
  compare(@Query() query: CompareQuery) {
    return this.service.compare(query);
  }
}
