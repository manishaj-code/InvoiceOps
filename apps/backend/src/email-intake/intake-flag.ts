// The server-wide switch for email intake (contracts §18): off unless ALLOW_EMAIL_INTAKE=yes.
import { CanActivate, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../common/config/env';
import { AppException } from '../common/exceptions/app.exception';

export const emailIntakeAllowed = (config: ConfigService<Env, true>): boolean =>
  config.get('ALLOW_EMAIL_INTAKE', { infer: true }) === 'yes';

/** While the switch is off the email intake routes behave as if they did not exist. */
@Injectable()
export class EmailIntakeAllowedGuard implements CanActivate {
  constructor(private readonly config: ConfigService<Env, true>) {}

  canActivate(): boolean {
    if (emailIntakeAllowed(this.config)) return true;
    throw new AppException('NOT_FOUND', 'Email intake is not enabled');
  }
}
