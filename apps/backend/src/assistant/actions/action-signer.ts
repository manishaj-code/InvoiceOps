// Signs and reads confirmation tokens with the configured secret and lifetime.
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../common/config/env';
import { readAction, signAction, type ActionClaims } from './action-token';

@Injectable()
export class ActionSigner {
  private readonly secret: string;
  private readonly ttlSeconds: number;

  constructor(config: ConfigService<Env, true>) {
    this.secret = config.get('JWT_SECRET', { infer: true });
    this.ttlSeconds = config.get('ASSISTANT_ACTION_TTL_SECONDS', {
      infer: true,
    });
  }

  sign(claims: Omit<ActionClaims, 'expiresAt' | 'nonce'>) {
    const expiresAt = Math.floor(Date.now() / 1000) + this.ttlSeconds;
    return {
      token: signAction(
        { ...claims, expiresAt, nonce: randomUUID() },
        this.secret,
      ),
      expiresAt: new Date(expiresAt * 1000).toISOString(),
    };
  }

  read(token: string): ActionClaims {
    return readAction(token, this.secret);
  }
}

/** The idempotency key the services store for this confirmation. */
export const keyOf = (claims: ActionClaims): string =>
  `assistant-${claims.nonce}`;
