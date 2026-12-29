import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { RequestWithId } from '../middleware/request-id.middleware';

/** Request facts recorded on audit rows. */
export interface RequestContext {
  requestId: string;
  ip?: string;
}

export const ReqContext = createParamDecorator(
  (_data: unknown, context: ExecutionContext): RequestContext => {
    const request = context.switchToHttp().getRequest<RequestWithId>();
    return { requestId: request.requestId, ip: request.ip };
  },
);
