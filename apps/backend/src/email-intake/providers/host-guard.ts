// The mail host is typed by a user and the server connects to it, so only public
// addresses are allowed. The caller connects to the address returned here, which stops a
// name from resolving differently between the check and the connection.
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { MailProviderError } from './mail-provider';

export type Lookup = (host: string) => Promise<{ address: string }[]>;

const resolveAll: Lookup = (host) => lookup(host, { all: true });

// One list per family: a combined list would also match IPv4 against IPv6 rules.
const blockedV4 = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blockedV4.addSubnet(network, prefix, 'ipv4');
}

const blockedV6 = new BlockList();
for (const [network, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['::ffff:0:0', 96],
  ['64:ff9b::', 96],
  ['2002::', 16],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  blockedV6.addSubnet(network, prefix, 'ipv6');
}

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blockedV4.check(address, 'ipv4');
  if (family === 6) return !blockedV6.check(address, 'ipv6');
  return false;
}

export async function resolvePublicAddress(
  host: string,
  resolve: Lookup = resolveAll,
): Promise<string> {
  let addresses: string[];
  try {
    addresses = isIP(host)
      ? [host]
      : (await resolve(host)).map((entry) => entry.address);
  } catch {
    throw new MailProviderError('The mail server name was not found');
  }
  if (addresses.length === 0) {
    throw new MailProviderError('The mail server name was not found');
  }
  if (!addresses.every(isPublicAddress)) {
    throw new MailProviderError(
      'The mail server must have a public internet address',
    );
  }
  return addresses[0];
}
