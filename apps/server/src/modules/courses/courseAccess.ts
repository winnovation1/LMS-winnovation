import type { Course, SyllabusDay } from '@prisma/client';
import type { CourseViewerAccess } from '@forge-loom/shared-types';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';

// Shared by sessions, assessments, and the progress rollup — all three need
// the same "can this viewer see/manage this course" checks.

export type CourseWithSyllabus = Course & { syllabus: SyllabusDay[] };

const SYLLABUS_INCLUDE = { syllabus: { orderBy: { dayNumber: 'asc' as const } } };

export async function requireCourse(courseId: string): Promise<CourseWithSyllabus> {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: SYLLABUS_INCLUDE,
  });
  if (!course) {
    throw new ApiError(404, 'Course not found');
  }
  return course;
}

export function isCourseTrainer(course: Course, userId: string): boolean {
  return course.trainerId === userId;
}

export async function isCourseAdminOwner(course: Course, userId: string): Promise<boolean> {
  const profile = await prisma.courseAdminProfile.findUnique({ where: { userId } });
  return Boolean(profile && course.createdBy === profile.id);
}

/**
 * The only enrollment statuses that grant access to course material.
 * pending_payment (checkout not finished) and refunded never do.
 */
export const ACCESS_GRANTING_ENROLLMENT_STATUSES = ['active', 'completed'] as const;

export async function isEnrolledStudent(course: Course, userId: string): Promise<boolean> {
  const count = await prisma.enrollment.count({
    where: {
      studentId: userId,
      courseId: course.id,
      status: { in: [...ACCESS_GRANTING_ENROLLMENT_STATUSES] },
    },
  });
  return count > 0;
}

export type { CourseViewerAccess };

/**
 * How a given user relates to a course, strongest first. Decides both whether
 * they may open it and whether they get playable lesson content.
 */
export async function resolveCourseViewerAccess(
  course: Course,
  userId: string
): Promise<CourseViewerAccess> {
  if (await isCourseAdminOwner(course, userId)) return 'owner';
  if (isCourseTrainer(course, userId)) return 'trainer';

  const enrollments = await prisma.enrollment.findMany({
    where: { studentId: userId, courseId: course.id },
    select: { status: true },
  });
  const statuses = new Set<string>(enrollments.map((e) => e.status));
  if (ACCESS_GRANTING_ENROLLMENT_STATUSES.some((status) => statuses.has(status))) {
    return 'enrolled';
  }
  if (statuses.has('pending_payment')) return 'pending_payment';
  return 'none';
}

/** Whether this access level may receive playable lesson content (video ids). */
export function canAccessLessonContent(access: CourseViewerAccess): boolean {
  return access === 'owner' || access === 'trainer' || access === 'enrolled';
}

export async function canViewCourse(
  course: Course,
  viewer: { userId: string }
): Promise<boolean> {
  return (
    isCourseTrainer(course, viewer.userId) ||
    (await isCourseAdminOwner(course, viewer.userId)) ||
    (await isEnrolledStudent(course, viewer.userId))
  );
}

export async function canManageCourseContent(course: Course, userId: string): Promise<boolean> {
  return isCourseTrainer(course, userId) || (await isCourseAdminOwner(course, userId));
}
