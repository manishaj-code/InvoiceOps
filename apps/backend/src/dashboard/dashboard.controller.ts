import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { ok } from '../common/http/response';
import { CAPABILITIES } from '../common/permissions';
import { DashboardService } from './dashboard.service';
import { DashboardQueryDto } from './dto/dashboard-query.dto';

@ApiTags('dashboard')
@ApiBearerAuth()
@Roles(CAPABILITIES['dashboard.view'])
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('summary')
  @ApiOperation({ summary: 'KPI figures' })
  async summary(
    @CurrentUser() user: AuthUser,
    @Query() query: DashboardQueryDto,
  ) {
    return ok(await this.dashboard.summary(user, query));
  }

  @Get('trends')
  @ApiOperation({ summary: 'Chart series' })
  async trends(
    @CurrentUser() user: AuthUser,
    @Query() query: DashboardQueryDto,
  ) {
    return ok(await this.dashboard.trends(user, query));
  }

  @Get('filters')
  @ApiOperation({ summary: 'Values for the dashboard filters' })
  async filters(@CurrentUser() user: AuthUser) {
    return ok(await this.dashboard.filterOptions(user));
  }
}
