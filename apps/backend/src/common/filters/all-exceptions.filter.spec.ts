import { ArgumentsHost, ForbiddenException } from '@nestjs/common';
import { AppException } from '../exceptions/app.exception';
import { AllExceptionsFilter, ErrorBody } from './all-exceptions.filter';

function run(exception: unknown): { status: number; body: ErrorBody } {
  const result = { status: 0, body: undefined as unknown as ErrorBody };
  const response = {
    status(code: number) {
      result.status = code;
      return this;
    },
    json(body: ErrorBody) {
      result.body = body;
    },
  };
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({ requestId: 'req-1' }),
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;
  new AllExceptionsFilter().catch(exception, host);
  return result;
}

describe('AllExceptionsFilter', () => {
  it('uses the code, status and details of an AppException', () => {
    const { status, body } = run(
      new AppException('CURRENCY_MISMATCH', 'Currencies differ', { a: 'USD' }),
    );
    expect(status).toBe(422);
    expect(body).toEqual({
      error: {
        code: 'CURRENCY_MISMATCH',
        message: 'Currencies differ',
        details: { a: 'USD' },
        requestId: 'req-1',
      },
    });
  });

  it('maps Nest HTTP exceptions to stable codes', () => {
    const { status, body } = run(new ForbiddenException());
    expect(status).toBe(403);
    expect(body.error.code).toBe('FORBIDDEN');
  });

  it('maps body-parser size errors', () => {
    const error = Object.assign(new Error('request entity too large'), {
      status: 413,
    });
    expect(run(error).body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('hides internal details of unexpected errors', () => {
    const { status, body } = run(new Error('secret table name exploded'));
    expect(status).toBe(500);
    expect(body.error.code).toBe('PROCESSING_FAILED');
    expect(JSON.stringify(body)).not.toContain('exploded');
  });
});
