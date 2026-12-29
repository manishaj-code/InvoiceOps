import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { PaginationQueryDto } from '../common/http/pagination';
import { ReqContext } from '../common/http/request-context';
import type { RequestContext } from '../common/http/request-context';
import { ok, paginated } from '../common/http/response';
import { CAPABILITIES } from '../common/permissions';
import { CreateUserDto, UpdateProfileDto, UpdateUserDto } from './dto/user.dto';
import { UsersService } from './users.service';

// Changing a password requires the current one, so guessing is limited too.
const PROFILE_RATE_LIMIT = { ttl: 60_000, limit: 10 };

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @Roles(CAPABILITIES['user.manage'])
  @ApiOperation({ summary: 'List members of the organization' })
  async list(
    @CurrentUser() user: AuthUser,
    @Query() query: PaginationQueryDto,
  ) {
    const { items, total } = await this.users.list(user.organizationId, query);
    return paginated(items, {
      page: query.page,
      pageSize: query.pageSize,
      total,
    });
  }

  @Post()
  @Roles(CAPABILITIES['user.manage'])
  @ApiOperation({ summary: 'Create a member' })
  async create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateUserDto,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.users.create(user, dto, context));
  }

  // Declared before ':id' so "me" is not read as an identifier.
  @Patch('me')
  @Throttle({ default: PROFILE_RATE_LIMIT })
  @ApiOperation({ summary: 'Change own name or password' })
  async updateProfile(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateProfileDto,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.users.updateProfile(user, dto, context));
  }

  @Patch(':id')
  @Roles(CAPABILITIES['user.manage'])
  @ApiOperation({ summary: 'Change name, role or active state of a member' })
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.users.update(user, id, dto, context));
  }
}
