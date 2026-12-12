import { prisma } from '../../config/prisma.js';

/**
 * Only students and course admins store a name; every other role is known
 * by its email. Seeded and real accounts use firstname.lastname@..., so the
 * local part reads well as a fallback ("rahul.deshmukh" -> "Rahul Deshmukh").
 */
export function nameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? email;
  const words = local
    .split(/[._\-+]+/)
    .map((w) => w.replace(/\d+/g, ''))
    .filter(Boolean);
  if (words.length === 0) return local;
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}

export interface NamedUser {
  id: string;
  name: string;
  email: string;
}

/** Display name + email for each user id (missing ids are left out). */
export async function loadNamedUsers(userIds: string[]): Promise<Map<string, NamedUser>> {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (ids.length === 0) return new Map();

  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      email: true,
      studentProfile: { select: { name: true } },
      courseAdminProfile: { select: { name: true } },
    },
  });

  return new Map(
    users.map((u) => [
      u.id,
      {
        id: u.id,
        email: u.email,
        name: u.studentProfile?.name || u.courseAdminProfile?.name || nameFromEmail(u.email),
      },
    ])
  );
}
