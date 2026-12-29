import { validateEnv } from './env';

const strong = 'x'.repeat(32);
const base = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  JWT_SECRET: strong,
};

describe('validateEnv', () => {
  it('applies defaults', () => {
    const env = validateEnv(base);
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3000,
      MAX_UPLOAD_MB: 10,
      ASSISTANT_MAX_INVOICES: 20,
      WORKER_ENABLED: true,
      CONFIDENCE_HIGH: 90,
      CONFIDENCE_LOW: 70,
    });
  });

  it('parses numbers, booleans and origin lists', () => {
    const env = validateEnv({
      ...base,
      PORT: '4000',
      WORKER_ENABLED: 'false',
      CORS_ORIGINS: 'http://a.test, http://b.test',
    });
    expect(env.PORT).toBe(4000);
    expect(env.WORKER_ENABLED).toBe(false);
    expect(env.CORS_ORIGINS).toEqual(['http://a.test', 'http://b.test']);
  });

  it('bounds the invoices per assistant run', () => {
    expect(
      validateEnv({ ...base, ASSISTANT_MAX_INVOICES: '5' })
        .ASSISTANT_MAX_INVOICES,
    ).toBe(5);
    expect(() =>
      validateEnv({ ...base, ASSISTANT_MAX_INVOICES: '0' }),
    ).toThrow();
    expect(() =>
      validateEnv({ ...base, ASSISTANT_MAX_INVOICES: '51' }),
    ).toThrow();
  });

  it('treats empty assignments as unset', () => {
    expect(validateEnv({ ...base, PORT: '' }).PORT).toBe(3000);
  });

  it('accepts either Supabase key name, secret key first', () => {
    expect(
      validateEnv({ ...base, SUPABASE_SERVICE_ROLE_KEY: 'role' }).SUPABASE_KEY,
    ).toBe('role');
    expect(
      validateEnv({
        ...base,
        SUPABASE_SECRET_KEY: 'secret',
        SUPABASE_SERVICE_ROLE_KEY: 'role',
      }).SUPABASE_KEY,
    ).toBe('secret');
  });

  it('requires a database URL', () => {
    expect(() => validateEnv({})).toThrow('DATABASE_URL');
  });

  it('requires a strong JWT secret in every environment', () => {
    expect(() => validateEnv({ ...base, JWT_SECRET: '' })).toThrow(
      /JWT_SECRET/,
    );
    expect(() => validateEnv({ ...base, JWT_EXPIRES_IN: 'soon' })).toThrow(
      /JWT_EXPIRES_IN/,
    );
  });

  it('requires strong secrets in production', () => {
    expect(() =>
      validateEnv({ ...base, NODE_ENV: 'production', JWT_SECRET: 'short' }),
    ).toThrow(/JWT_SECRET.*INTERNAL_SERVICE_SECRET/);
    expect(() =>
      validateEnv({
        ...base,
        NODE_ENV: 'production',
        INTERNAL_SERVICE_SECRET: strong,
      }),
    ).not.toThrow();
  });

  it('never echoes values in error messages', () => {
    let message = '';
    try {
      validateEnv({ DATABASE_URL: 'mysql://user:hunter2@host/db' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('DATABASE_URL');
    expect(message).not.toContain('hunter2');
  });
});

describe('validateEnv: processing pipeline switch', () => {
  it.each([
    ['yes', 'yes'],
    ['no', 'no'],
    [' NO ', 'no'],
    ['Yes', 'yes'],
  ])('reads AWS_LIVE=%j as %s', (value, expected) => {
    expect(validateEnv({ ...base, AWS_LIVE: value }).AWS_LIVE).toBe(expected);
  });

  it('leaves the pipeline to the AI service when AWS_LIVE is unset or empty', () => {
    expect(validateEnv(base).AWS_LIVE).toBeUndefined();
    expect(validateEnv({ ...base, AWS_LIVE: '' }).AWS_LIVE).toBeUndefined();
  });

  it.each(['true', '1', 'maybe', 'nope'])(
    'rejects AWS_LIVE=%s instead of falling back to a default',
    (value) => {
      expect(() => validateEnv({ ...base, AWS_LIVE: value })).toThrow(
        /AWS_LIVE/,
      );
    },
  );

  it('bounds the local extraction timeout and defaults it to 120 seconds', () => {
    expect(validateEnv(base).LOCAL_EXTRACT_TIMEOUT_SECONDS).toBe(120);
    expect(
      validateEnv({ ...base, LOCAL_EXTRACT_TIMEOUT_SECONDS: '300' })
        .LOCAL_EXTRACT_TIMEOUT_SECONDS,
    ).toBe(300);
    expect(() =>
      validateEnv({ ...base, LOCAL_EXTRACT_TIMEOUT_SECONDS: '5' }),
    ).toThrow(/LOCAL_EXTRACT_TIMEOUT_SECONDS/);
  });
});
