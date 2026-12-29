import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Organization, Prisma, Role, User } from '@prisma/client';
import { AuditEntry, AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import type { Env } from '../common/config/env';
import { AppException } from '../common/exceptions/app.exception';
import type { RequestContext } from '../common/http/request-context';
import { logger } from '../common/logger/logger';
import { hashPassword, verifyPassword } from '../common/security/password';
import { emailIntakeAllowed } from '../email-intake/intake-flag';
import { PrismaService } from '../prisma/prisma.service';
import type { LoginDto } from './dto/login.dto';
import type { SignupDto } from './dto/signup.dto';
import { Profile, toProfile } from './profile';

export const MAX_FAILED_LOGINS = 5;
export const FAILURE_WINDOW_MS = 15 * 60_000;
export const LOCKOUT_MS = 15 * 60_000;

export interface JwtPayload {
  sub: string;
  orgId: string;
  role: string;
  jti: string;
}

export type LoginResult = Profile & {
  accessToken: string;
  tokenType: 'Bearer';
};

@Injectable()
export class AuthService {
  /** Verified for unknown emails so response time does not reveal accounts. */
  private readonly decoyHash = hashPassword(randomUUID());

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Creates the organization, its first ADMIN and the session in one call. */
  async signup(dto: SignupDto, context: RequestContext): Promise<LoginResult> {
    const passwordHash = await hashPassword(dto.password);
    try {
      const { user, organization } = await this.prisma.$transaction(
        async (tx) => {
          const organization = await tx.organization.create({
            data: { name: dto.organizationName },
          });
          const user = await tx.user.create({
            data: {
              email: dto.email,
              name: dto.name,
              passwordHash,
              memberships: {
                create: { organizationId: organization.id, role: Role.ADMIN },
              },
            },
          });
          await this.audit.log(
            {
              organizationId: organization.id,
              actorId: user.id,
              action: 'auth.signup',
              entityType: 'Organization',
              entityId: organization.id,
              after: {
                organizationName: organization.name,
                email: user.email,
                role: Role.ADMIN,
              },
              correlationId: context.requestId,
              ip: context.ip,
            },
            tx,
          );
          return { user, organization };
        },
      );
      return await this.startSession(user, organization, Role.ADMIN);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new AppException('CONFLICT', 'This email is already in use');
      }
      throw error;
    }
  }

  async login(dto: LoginDto, context: RequestContext): Promise<LoginResult> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: {
        memberships: {
          where: { isActive: true },
          orderBy: { createdAt: 'asc' },
          take: 1,
          include: { organization: true },
        },
      },
    });
    const valid = await verifyPassword(
      user?.passwordHash ?? (await this.decoyHash),
      dto.password,
    );
    const membership = user?.memberships[0];
    if (!user?.isActive || !membership) {
      logger.warn({ requestId: context.requestId }, 'Login rejected');
      throw this.rejected();
    }

    const { organizationId, organization, role } = membership;
    const auditBase = {
      organizationId,
      actorId: user.id,
      entityType: 'User',
      entityId: user.id,
      correlationId: context.requestId,
      ip: context.ip,
    };
    const locked = !!user.lockedUntil && user.lockedUntil > new Date();
    if (locked || !valid) {
      const failure: AuditEntry = {
        ...auditBase,
        action: 'auth.login_failed',
        after: { reason: locked ? 'locked' : 'bad_password' },
      };
      // A locked account is not counted again, so there is only the audit row.
      if (locked) await this.audit.log(failure);
      else await this.recordFailure(user.id, failure);
      throw this.rejected();
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { failedLogins: 0, lastFailedLoginAt: null, lockedUntil: null },
      });
      await this.audit.log({ ...auditBase, action: 'auth.login' }, tx);
    });

    return this.startSession(user, organization, role);
  }

  /** Tokens are short-lived and not revoked server-side (docs/20). */
  async logout(user: AuthUser, context: RequestContext): Promise<void> {
    await this.audit.log({
      organizationId: user.organizationId,
      actorId: user.userId,
      action: 'auth.logout',
      entityType: 'User',
      entityId: user.userId,
      correlationId: context.requestId,
      ip: context.ip,
    });
  }

  async me(user: AuthUser): Promise<Profile> {
    const membership = await this.prisma.organizationMember.findUniqueOrThrow({
      where: {
        userId_organizationId: {
          userId: user.userId,
          organizationId: user.organizationId,
        },
      },
      include: { user: true, organization: true },
    });
    return this.profileOf(
      membership.user,
      membership.organization,
      membership.role,
    );
  }

  private async startSession(
    user: User,
    organization: Organization,
    role: Role,
  ): Promise<LoginResult> {
    const payload: JwtPayload = {
      sub: user.id,
      orgId: organization.id,
      role,
      jti: randomUUID(),
    };
    return {
      accessToken: await this.jwt.signAsync(payload),
      tokenType: 'Bearer',
      ...this.profileOf(user, organization, role),
    };
  }

  private profileOf(
    user: User,
    organization: Organization,
    role: Role,
  ): Profile {
    return toProfile(user, organization, role, {
      emailIntake: emailIntakeAllowed(this.config),
    });
  }

  /** Counts failures inside the window and locks the account at the limit. */
  private async recordFailure(
    userId: string,
    failure: AuditEntry,
  ): Promise<void> {
    const now = Date.now();
    await this.prisma.$transaction(async (tx) => {
      await tx.user.updateMany({
        where: {
          id: userId,
          lastFailedLoginAt: { lt: new Date(now - FAILURE_WINDOW_MS) },
        },
        data: { failedLogins: 0 },
      });
      // The increment takes the row lock, so parallel attempts are all counted.
      const { failedLogins } = await tx.user.update({
        where: { id: userId },
        data: {
          failedLogins: { increment: 1 },
          lastFailedLoginAt: new Date(now),
        },
        select: { failedLogins: true },
      });
      if (failedLogins >= MAX_FAILED_LOGINS) {
        await tx.user.update({
          where: { id: userId },
          data: { lockedUntil: new Date(now + LOCKOUT_MS), failedLogins: 0 },
        });
      }
      await this.audit.log(failure, tx);
    });
  }

  /** One message for every failure: no account enumeration. */
  private rejected(): AppException {
    return new AppException('UNAUTHENTICATED', 'Invalid email or password');
  }
}
