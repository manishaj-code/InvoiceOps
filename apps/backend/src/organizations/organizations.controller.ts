import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { ReqContext } from '../common/http/request-context';
import type { RequestContext } from '../common/http/request-context';
import { ok } from '../common/http/response';
import { CAPABILITIES } from '../common/permissions';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { OrganizationsService } from './organizations.service';

@ApiTags('organization')
@ApiBearerAuth()
@Roles(CAPABILITIES['org.manage'])
@Controller('organization')
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Get()
  @ApiOperation({ summary: 'Organization settings' })
  async get(@CurrentUser() user: AuthUser) {
    return ok(await this.organizations.get(user.organizationId));
  }

  @Patch()
  @ApiOperation({ summary: 'Update organization settings' })
  async update(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateOrganizationDto,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.organizations.update(user, dto, context));
  }
}
