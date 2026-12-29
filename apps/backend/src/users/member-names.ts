import type { OrgClient } from '../prisma/tenant-prisma';

/**
 * Names of members of the organization, for rows that store only a user id.
 * Ids outside the organization resolve to null.
 */
export async function memberNames(
  db: OrgClient,
  userIds: (string | null)[],
): Promise<(id: string | null) => { id: string; name: string } | null> {
  const ids = [...new Set(userIds.filter((id): id is string => Boolean(id)))];
  const members = ids.length
    ? await db.organizationMember.findMany({
        where: { userId: { in: ids } },
        select: { user: { select: { id: true, name: true } } },
      })
    : [];
  const names = new Map(members.map((m) => [m.user.id, m.user]));
  return (id) => (id ? (names.get(id) ?? null) : null);
}
