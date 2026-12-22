import type { CoursePublicInfoDto } from '@forge-loom/shared-types';
import type { CourseWithSyllabus } from './courseAccess.js';

/**
 * Relations needed for the public "who runs this course" facts shown in the
 * catalog and course preview. Selects only what's shown: the course admin's
 * name/department and the trainer's expertise — never the trainer's email.
 */
export const PUBLIC_INFO_INCLUDE = {
  courseAdmin: { select: { name: true, department: true } },
  trainer: { select: { trainerProfile: { select: { expertise: true } } } },
} as const;

export type CourseWithPublicInfo = CourseWithSyllabus & {
  courseAdmin: { name: string; department: string | null } | null;
  trainer: { trainerProfile: { expertise: string[] } | null } | null;
};

export function toPublicInfo(course: CourseWithPublicInfo): CoursePublicInfoDto {
  return {
    offeredBy: course.courseAdmin
      ? { name: course.courseAdmin.name, department: course.courseAdmin.department }
      : null,
    trainer: {
      assigned: Boolean(course.trainerId),
      expertise: course.trainer?.trainerProfile?.expertise ?? [],
    },
  };
}
