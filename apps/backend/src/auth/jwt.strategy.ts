import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { isUUID } from 'class-validator';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { AuthUser } from '../common/auth/auth-user';
import type { Env } from '../common/config/env';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from './auth.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService<Env, true>,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.get('JWT_SECRET', { infer: true }),
      algorithms: ['HS256'],
      ignoreExpiration: false,
    });
  }

  /**
   * Re-reads the membership on every request so deactivation and role changes
   * apply immediately; the role in the token is never trusted.
   */
  async validate(payload: JwtPayload): Promise<AuthUser | false> {
    if (!isUUID(payload.sub) || !isUUID(payload.orgId)) return false;
    const membership = await this.prisma.organizationMember.findUnique({
      where: {
        userId_organizationId: {
          userId: payload.sub,
          organizationId: payload.orgId,
        },
      },
      include: { user: { select: { isActive: true } } },
    });
    if (!membership?.isActive || !membership.user.isActive) return false;
    return {
      userId: membership.userId,
      organizationId: membership.organizationId,
      role: membership.role,
    };
  }
}
