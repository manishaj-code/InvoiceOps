import { isPublicAddress, resolvePublicAddress } from './host-guard';

describe('mail host guard', () => {
  it.each(['8.8.8.8', '142.250.4.108', '2607:f8b0:4004:c07::6c'])(
    'allows the public address %s',
    (address) => expect(isPublicAddress(address)).toBe(true),
  );

  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '192.168.1.10',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '::1',
    '::',
    '::ffff:127.0.0.1',
    '::ffff:8.8.8.8',
    'fd00::1',
    'fe80::1',
    'not-an-address',
  ])('refuses %s', (address) => expect(isPublicAddress(address)).toBe(false));

  it('returns the address to connect to', async () => {
    const resolve = () => Promise.resolve([{ address: '8.8.8.8' }]);
    await expect(resolvePublicAddress('imap.test', resolve)).resolves.toBe(
      '8.8.8.8',
    );
  });

  it('refuses a name when any of its addresses is private', async () => {
    const resolve = () =>
      Promise.resolve([{ address: '8.8.8.8' }, { address: '10.0.0.5' }]);
    await expect(resolvePublicAddress('imap.test', resolve)).rejects.toThrow(
      'public internet address',
    );
  });

  it('refuses a private IP literal and an unknown name', async () => {
    await expect(resolvePublicAddress('127.0.0.1')).rejects.toThrow(
      'public internet address',
    );
    const resolve = () => Promise.reject(new Error('ENOTFOUND'));
    await expect(resolvePublicAddress('nope.invalid', resolve)).rejects.toThrow(
      'not found',
    );
  });
});
