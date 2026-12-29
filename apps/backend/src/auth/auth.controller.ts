import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Public } from '../common/auth/decorators';
import { ReqContext } from '../common/http/request-context';
import type { RequestContext } from '../common/http/request-context';
import { ok } from '../common/http/response';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { SignupDto } from './dto/signup.dto';

export const LOGIN_RATE_LIMIT = { ttl: 60_000, limit: 5 };
export const SIGNUP_RATE_LIMIT = { ttl: 60_000, limit: 5 };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ default: SIGNUP_RATE_LIMIT })
  @Post('signup')
  @ApiOperation({
    summary: 'Register an organization and its first administrator',
  })
  async signup(@Body() dto: SignupDto, @ReqContext() context: RequestContext) {
    return ok(await this.auth.signup(dto, context));
  }

  @Public()
  @Throttle({ default: LOGIN_RATE_LIMIT })
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Exchange email and password for an access token' })
  async login(@Body() dto: LoginDto, @ReqContext() context: RequestContext) {
    return ok(await this.auth.login(dto, context));
  }

  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(200)
  @ApiOperation({ summary: 'Record sign-out; the client discards the token' })
  async logout(
    @CurrentUser() user: AuthUser,
    @ReqContext() context: RequestContext,
  ) {
    await this.auth.logout(user, context);
    return ok({ loggedOut: true });
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'Current user, organization, role, capabilities' })
  async me(@CurrentUser() user: AuthUser) {
    return ok(await this.auth.me(user));
  }
}
