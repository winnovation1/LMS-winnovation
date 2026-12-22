import type { Assessment } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import { isCourseAdminOwner, isCourseTrainer, requireCourse } from '../courses/courseAccess.js';
import { loadCompletion } from './courseCompletion.js';

interface Viewer {
  userId: string;
  role: string;
}

export interface CourseProgressResult {
  courseId: string;
  overallPercent: number;
  modulesCompleted: number;
  modulesTotal: number;
  nextSession: { dayNumber: number; scheduledDate: Date } | null;
  nextAssessment: Assessment | null;
}

// The single computed rollup a KPI view needs — everything here is
// recomputed live on each read rather than cached, which is fine at
// per-student, per-course query volume (same call the architecture doc
// makes for builderScore-scale rollups, revisit only if this becomes a
// bottleneck).
export async function getStudentCourseProgress(
  studentId: string,
  courseId: string,
  viewer: Viewer
): Promise<CourseProgressResult> {
  const course = await requireCourse(courseId);

  const allowed =
    viewer.userId === studentId ||
    isCourseTrainer(course, viewer.userId) ||
    (await isCourseAdminOwner(course, viewer.userId));
  if (!allowed) {
    throw new ApiError(403, 'You do not have access to this progress data');
  }

  const completion = await loadCompletion(course, studentId);

  let nextSession: { dayNumber: number; scheduledDate: Date } | null = null;
  if (course.deliveryMode === 'offline') {
    const upcoming = await prisma.courseSession.findFirst({
      where: { courseId, status: 'scheduled' },
      orderBy: { scheduledDate: 'asc' },
    });
    if (upcoming) {
      nextSession = { dayNumber: upcoming.dayNumber, scheduledDate: upcoming.scheduledDate };
    }
  }

  const nextAssessment = await prisma.assessment.findFirst({
    where: { courseId, scheduledDate: { gte: new Date() } },
    orderBy: { scheduledDate: 'asc' },
  });

  return {
    courseId,
    // Shared with the roster and certificate eligibility (courseCompletion.ts).
    overallPercent: completion.percent,
    modulesCompleted: completion.modulesCompleted,
    modulesTotal: completion.modulesTotal,
    nextSession,
    nextAssessment,
  };
}
