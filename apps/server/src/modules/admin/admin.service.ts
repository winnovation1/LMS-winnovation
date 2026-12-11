import type { User } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import { loadNamedUsers } from '../users/displayName.js';
import type { UpdateUserStatusInput } from './admin.validation.js';

export interface NationalStats {
  totalColleges: number;
  totalStudents: number;
  venturesLaunched: number;
  // No Placement data exists yet (schema-stub only, per milestone-1.md Phase
  // 10's own scope) — there is no real before/after employment signal to
  // compute a lift from, so this stays null rather than a fabricated number.
  employabilityLiftPercent: null;
  totalTrainers: number;
  totalMentors: number;
  totalCourses: number;
  publishedCourses: number;
  totalBatches: number;
  activeEnrollments: number;
}

export async function getNationalStats(): Promise<NationalStats> {
  const [
    totalColleges,
    totalStudents,
    venturesLaunched,
    totalTrainers,
    totalMentors,
    totalCourses,
    publishedCourses,
    totalBatches,
    activeEnrollments,
  ] = await Promise.all([
    prisma.college.count(),
    prisma.studentProfile.count(),
    prisma.investorAccessGrant.count(),
    prisma.user.count({ where: { role: 'trainer' } }),
    prisma.user.count({ where: { role: 'mentor' } }),
    prisma.course.count(),
    prisma.course.count({ where: { status: 'published' } }),
    prisma.cohort.count(),
    prisma.enrollment.count({ where: { status: { in: ['active', 'completed'] } } }),
  ]);

  return {
    totalColleges,
    totalStudents,
    venturesLaunched,
    employabilityLiftPercent: null,
    totalTrainers,
    totalMentors,
    totalCourses,
    publishedCourses,
    totalBatches,
    activeEnrollments,
  };
}

export interface UserRow {
  user: User;
  collegeName: string | null;
  name?: string;
}

export async function listUsers(): Promise<UserRow[]> {
  const users = await prisma.user.findMany({ orderBy: { createdAt: 'desc' } });
  const names = await loadNamedUsers(users.map((u) => u.id));
  const collegeIds = [
    ...new Set(users.map((u) => u.collegeId).filter((id): id is string => Boolean(id))),
  ];
  const colleges = await prisma.college.findMany({ where: { id: { in: collegeIds } } });
  const nameByCollegeId = new Map(colleges.map((c) => [c.id, c.name]));

  return users.map((user) => ({
    user,
    collegeName: user.collegeId ? (nameByCollegeId.get(user.collegeId) ?? null) : null,
    name: names.get(user.id)?.name,
  }));
}

export async function updateUserStatus(
  userId: string,
  input: UpdateUserStatusInput
): Promise<User> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new ApiError(404, 'User not found');
  }
  return prisma.user.update({ where: { id: userId }, data: { status: input.status } });
}
