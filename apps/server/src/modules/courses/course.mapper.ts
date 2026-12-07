import type { CourseDto, CourseViewerAccess } from '@forge-loom/shared-types';
import type { CourseWithSyllabus } from './courseAccess.js';

export interface CourseDtoOptions {
  /**
   * 'include' only for viewers allowed to play lessons (owner, assigned
   * trainer, enrolled student). Required on every call so leaking video ids
   * is never the default.
   */
  lessonVideos: 'include' | 'withhold';
  viewerAccess?: CourseViewerAccess;
}

export function toCourseDto(course: CourseWithSyllabus, options: CourseDtoOptions): CourseDto {
  const includeVideos = options.lessonVideos === 'include';
  return {
    id: course.id,
    title: course.title,
    description: course.description ?? undefined,
    deliveryMode: course.deliveryMode,
    durationHours: course.durationHours,
    durationDays: course.durationDays,
    price: course.price.toNumber(),
    currency: course.currency,
    status: course.status,
    syllabus: course.syllabus.map((day) => ({
      id: day.id,
      dayNumber: day.dayNumber,
      title: day.title,
      description: day.description ?? undefined,
      hasVideo: Boolean(day.youtubeVideoId),
      ...(includeVideos && day.youtubeVideoId ? { youtubeVideoId: day.youtubeVideoId } : {}),
    })),
    trainerId: course.trainerId ?? null,
    createdAt: course.createdAt.toISOString(),
    updatedAt: course.updatedAt.toISOString(),
    ...(options.viewerAccess && { viewerAccess: options.viewerAccess }),
  };
}
