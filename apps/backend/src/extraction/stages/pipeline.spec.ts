import { Pipeline } from './pipeline';

function register(awsLive: string | undefined) {
  const registered = new Map<string, unknown>();
  const start = { name: 'aws-start' };
  const local = { name: 'local-start' };
  const other = { name: 'other' };
  const pipeline = new Pipeline(
    {
      register: (stage: string, handler: unknown) =>
        registered.set(stage, handler),
    } as never,
    start as never,
    local as never,
    { get: () => awsLive } as never,
    other as never,
    other as never,
    other as never,
    other as never,
  );
  pipeline.onModuleInit();
  return { registered, start, local, other };
}

describe('Pipeline stage registration', () => {
  it.each([undefined, 'yes'])(
    'keeps the AWS start stage when AWS_LIVE is %s',
    (value) => {
      const { registered, start } = register(value);
      expect(registered.get('STAGE_S3')).toBe(start);
      expect(registered.get('START_TEXTRACT')).toBe(start);
    },
  );

  it('uses the local start stage when AWS_LIVE=no, and only for the start', () => {
    const { registered, local, other } = register('no');
    expect(registered.get('STAGE_S3')).toBe(local);
    expect(registered.get('START_TEXTRACT')).toBe(local);
    for (const stage of ['POLL_TEXTRACT', 'NORMALIZE', 'PERSIST', 'CLEANUP']) {
      expect(registered.get(stage)).toBe(other);
    }
  });
});
