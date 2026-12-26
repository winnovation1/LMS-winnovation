export type CourseDeliveryMode = 'online' | 'offline';
export type CourseStatus = 'draft' | 'published' | 'archived';

export interface CourseAdminProfileDto {
  name: string;
  department: string | null;
}

export interface SyllabusDayDto {
  // Stable identity of a saved day. Send it back on update so student progress
  // follows the day when it's moved; omit it for newly added days.
  id?: string;
  dayNumber: number;
  title: string;
  description?: string;
  // Online-only: the syllabus day's video (Phase 4). Unlisted YouTube videos
  // only — Private videos fail to embed for students.
  // Only sent to viewers allowed to play the lesson (enrolled students, the
  // assigned trainer, the owning course admin) — see `hasVideo` otherwise.
  youtubeVideoId?: string;
  // Response-only: whether the day has a video, sent to everyone so a course
  // preview can show it without revealing the video itself. Ignored on input.
  hasVideo?: boolean;
}

/**
 * The requesting user's relationship to a course (GET /api/courses/:id only).
 * Only owner, trainer and enrolled (active or completed) get lesson videos.
 */
export type CourseViewerAccess = 'owner' | 'trainer' | 'enrolled' | 'pending_payment' | 'none';

export interface CourseDto {
  id: string;
  title: string;
  description?: string;
  deliveryMode: CourseDeliveryMode;
  durationHours: number;
  durationDays: number;
  price: number;
  currency: string;
  status: CourseStatus;
  syllabus: SyllabusDayDto[];
  // The Trainer assigned to teach this course (Phase 3) — null until a
  // course_admin assigns one. No dedicated faculty/roster system exists yet
  // (that's Phase 6); this is the minimal bridge until then.
  trainerId: string | null;
  createdAt: string;
  updatedAt: string;
  /** Present on GET /api/courses/:id: the requester's access to this course. */
  viewerAccess?: CourseViewerAccess;
  /** Catalog and course preview: public facts about who runs the course. */
  publicInfo?: CoursePublicInfoDto;
}

/**
 * What a prospective student may see about who runs a course. Trainers have
 * no display name in the data model, and their email is deliberately NOT
 * shown to students — only whether one is assigned and their listed expertise.
 */
export interface CoursePublicInfoDto {
  offeredBy: { name: string; department: string | null } | null;
  trainer: { assigned: boolean; expertise: string[] };
}

export interface CourseStatsDto {
  /** Active + completed enrollments (i.e. students who have paid / been admitted). */
  enrolledCount: number;
  completedCount: number;
  pendingPaymentCount: number;
  /** Sum of payments from active + completed enrollments, in the course's currency. */
  revenue: number;
}

/** A course as listed for its owning course_admin (GET /api/courses/mine). */
export interface CourseAdminCourseDto extends CourseDto {
  stats: CourseStatsDto;
  trainerEmail: string | null;
}

/** An assignable trainer for the course editor's dropdown. */
export interface TrainerOptionDto {
  id: string;
  name: string;
  email: string;
  collegeName?: string;
}

/** Accurate, owner-scoped figures for the Course Admin dashboard. */
export interface CourseAdminDashboardStatsDto {
  courses: number;
  activeBatches: number;
  studentsEnrolled: number;
  completionPercent: number;
  toGrade: number;
  completedClasses: number;
  scheduledClasses: number;
  classAssignments: number;
  classSubmissions: number;
  classWorkToGrade: number;
}

export type CatalogSort = 'newest' | 'price_asc' | 'price_desc' | 'title_asc' | 'duration_asc';
export type CatalogPriceFilter = 'free' | 'paid';

/** GET /api/catalog query. Every field optional; `cursor` comes from the previous page. */
export interface CatalogQuery {
  q?: string;
  deliveryMode?: CourseDeliveryMode;
  price?: CatalogPriceFilter;
  sort?: CatalogSort;
  limit?: number;
  cursor?: string;
}

export interface CourseListPageDto {
  courses: CourseDto[];
  /** Opaque; pass back as `cursor` for the next page. null on the last page. */
  nextCursor: string | null;
  /** Courses matching the filters (all pages). */
  total: number;
}
