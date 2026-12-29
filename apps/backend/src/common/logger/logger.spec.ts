import { createLogger, scrubText } from './logger';

describe('logger redaction', () => {
  it('redacts sensitive keys, including nested ones', () => {
    const lines: string[] = [];
    const log = createLogger({ write: (line) => void lines.push(line) });
    log.level = 'info';
    log.info({
      password: 'p1',
      user: { passwordHash: 'p2' },
      req: { headers: { authorization: 'p3' } },
    });
    const output = lines.join('');
    expect(output).toContain('[REDACTED]');
    expect(output).not.toMatch(/p[123]"/);
  });

  it('masks connection-string passwords, even ones containing "@"', () => {
    const text = scrubText(
      'cannot reach postgresql://user:pa@ss@db.example:5432/postgres now',
    );
    expect(text).toBe(
      'cannot reach postgresql://user:***@db.example:5432/postgres now',
    );
  });
});
