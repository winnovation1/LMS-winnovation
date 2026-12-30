import type { StudentCertificateStatusDto } from '@forge-loom/shared-types';
import { completionPercent } from '../certificates/eligibility';
import { certificateStatusKey } from '../course-player/hooks';
import { useRef } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { useInfiniteQuery, useMutation, useQuery, useQueries, useQueryClient } from '@tanstack/react-query';
import type {
  AssessmentDto,
  AttendanceHistoryEntryDto,
  BookingDto,
  CertificateDto,
  CourseDto,
  CourseListPageDto,
  CourseProgressDto,
  CreateEnrollmentResponseDto,
  EnrollmentDto,
  EventDto,
  NotificationDto,
  ProblemStatementDto,
  StudentCourseClassroomDto,
  TeamSprintsDto,
  VideoProgressDto,
} from '@forge-loom/shared-types';
import { apiRequest, ApiClientError } from '../../lib/apiClient';
import { openRazorpayCheckout } from '../../lib/razorpay';
import { catalogQueryString, type CatalogFilters } from '../catalog/catalogFilters';
import type {
  ActivityItem,
  CourseStatus,
  CourseSummary,
  EventItem,
  FeaturedEvent,
  LearningStreak,
  MentorSession,
  MentorSummary,
  ProblemStatement,
  Sprint,
  StudentStats,
  UpcomingEvent,
  WeeklyProgress,
} from './types';

// Each hook below is a thin useQuery wrapper around the real API
// (enrollments, catalog, progress, sprints, bookings, events, certificates);
// the pages consuming these hooks never call apiRequest directly.

export function useStudentStats() {
  return useQuery({
    queryKey: ['student', 'stats'],
    queryFn: () => apiRequest<StudentStats>('/api/student-stats/me'),
  });
}

const ENROLLMENTS_KEY = ['student', 'enrollments'];

// No leveling/difficulty field exists on the real course model, and real
// watch/attendance progress isn't computed until Phase 3/4 — until then this
// maps an enrollment into the existing CourseSummary shape with the
// best-available stand-ins, disclosed in the Phase 2 report.
const CARD_ACCENTS = [
  'bg-blue-600',
  'bg-emerald-600',
  'bg-violet-600',
  'bg-orange-500',
  'bg-teal-600',
  'bg-pink-600',
];

function enrollmentStatusToCourseStatus(status: EnrollmentDto['status']): CourseStatus {
  switch (status) {
    case 'active':
      return 'in_progress';
    case 'completed':
      return 'completed';
    case 'refunded':
      return 'dropped';
    case 'pending_payment':
      return 'pending_payment';
    default:
      return 'upcoming';
  }
}

function toCourseSummary(enrollment: EnrollmentDto, index: number): CourseSummary {
  const pending = enrollment.status === 'pending_payment';
  return {
    id: enrollment.courseId,
    name: enrollment.course?.title ?? 'Course',
    level: 'Beginner',
    timeSpent: enrollment.course?.timeSpent,
    status: enrollmentStatusToCourseStatus(enrollment.status),
    progressPercent: enrollment.status === 'completed' ? 100 : 0,
    updatedLabel: pending
      ? 'Payment not completed'
      : enrollment.enrolledAt
        ? `Enrolled ${new Date(enrollment.enrolledAt).toLocaleDateString()}`
        : 'Enrolled',
    accentClassName: CARD_ACCENTS[index % CARD_ACCENTS.length] ?? 'bg-blue-600',
  };
}

// A course can have several enrollments over time (e.g. refunded, then bought
// again). Show one card per course, for the enrollment that matters most.
const ENROLLMENT_PRIORITY: Record<EnrollmentDto['status'], number> = {
  active: 3,
  completed: 3,
  pending_payment: 2,
  refunded: 1,
};

function onePerCourse(enrollments: EnrollmentDto[]): EnrollmentDto[] {
  const byCourse = new Map<string, EnrollmentDto>();
  for (const enrollment of enrollments) {
    const current = byCourse.get(enrollment.courseId);
    if (!current || ENROLLMENT_PRIORITY[enrollment.status] > ENROLLMENT_PRIORITY[current.status]) {
      byCourse.set(enrollment.courseId, enrollment);
    }
  }
  return [...byCourse.values()];
}

export function useStudentCourses() {
 const { user } = useAuth();
 const studentId = user?.id;
 const query = useQuery({
    queryKey: ['student', 'courses'],
    queryFn: async () => {
      try {
        const r = await apiRequest<{ enrollments: EnrollmentDto[] }>('/api/enrollments/mine');
        return onePerCourse(r.enrollments ?? []).map(toCourseSummary);
      } catch (err) {
        console.warn('Could not fetch enrollments, fallback to empty list:', err);
        return [];
      }
    },
  });
  const courses = query.data ?? [];
  const progressQueries = useQueries({
    queries: courses.map((course) => ({
      queryKey: ['student', 'course-progress', studentId, course.id],
      queryFn: () =>
        apiRequest<{ progress: CourseProgressDto }>(
        `/api/students/${studentId}/course-progress?courseId=${course.id}`, 
        ).then((r) => r.progress),
      enabled: Boolean(studentId),
    })),
  });
  const statusQuery = useQuery({
    queryKey: certificateStatusKey,
    queryFn: () =>
      apiRequest<{ courses: StudentCertificateStatusDto[] }>('/api/certificates/status').then(
        (r) => r.courses ?? [],
      ),
    enabled: Boolean(studentId),
  });
  const statusList = statusQuery.data ?? [];
  const progressPercentFor = (courseId: string, i: number): number => {
    const status = statusList.find((s) => s.courseId === courseId);
    if (status) return completionPercent(status.completion, status.eligibility.policy);
    return progressQueries[i]?.data?.overallPercent ?? 0;
  };
  return {
    ...query,
    data: courses.map((course, i) => {
      const percent = progressPercentFor(course.id, i);
      return {
        ...course,
        progressPercent: percent,
        status: percent >= 100 ? 'completed' : course.status,
      };
    }),
  };
}

export const CATALOG_PAGE_SIZE = 12;

/**
 * The published catalog, one page at a time ("Load more"). Filters live in
 * the query key, so changing one starts again from the first page. Errors
 * propagate: a failed load must not look like an empty catalog.
 */
export function useCatalog(filters: CatalogFilters) {
  return useInfiniteQuery({
    queryKey: ['student', 'catalog', filters],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      apiRequest<CourseListPageDto>(
        `/api/catalog?${catalogQueryString(filters, CATALOG_PAGE_SIZE, pageParam)}`
      ),
    getNextPageParam: (lastPage) => lastPage.nextCursor,
  });
}

/** The student's enrollments, for course access states. Errors propagate. */
export function useMyEnrollments() {
  return useQuery({
    queryKey: ENROLLMENTS_KEY,
    queryFn: () =>
      apiRequest<{ enrollments: EnrollmentDto[] }>('/api/enrollments/mine').then(
        (r) => r.enrollments ?? []
      ),
  });
}

interface EnrollInput {
  courseId: string;
  courseTitle: string;
  userEmail?: string;
}

// Three real network round-trips, not one: create the enrollment + a
// Razorpay order, let the user actually pay via Checkout.js (test-mode cards
// only, per the account's current key), then verify the signature server-side
// before the enrollment is considered active. A dismissed/cancelled checkout
// rejects with RazorpayDismissedError rather than silently failing.
export function useEnroll() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ courseId, courseTitle, userEmail }: EnrollInput) => {
      const created = await apiRequest<CreateEnrollmentResponseDto>('/api/enrollments', {
        method: 'POST',
        body: { courseId },
      });

      // Free course: the server has already activated the enrollment.
      if (!created.razorpay) {
        return created.enrollment;
      }

      const payment = await openRazorpayCheckout({
        key: created.razorpay.keyId,
        amount: created.razorpay.amount,
        currency: created.razorpay.currency,
        order_id: created.razorpay.orderId,
        name: 'Forge Loom',
        description: courseTitle,
        prefill: userEmail ? { email: userEmail } : undefined,
      });

      const verified = await apiRequest<{ enrollment: EnrollmentDto }>(
        `/api/enrollments/${created.enrollment.id}/verify-payment`,
        {
          method: 'POST',
          body: {
            razorpayPaymentId: payment.razorpay_payment_id,
            razorpayOrderId: payment.razorpay_order_id,
            razorpaySignature: payment.razorpay_signature,
          },
        }
      );
      return verified.enrollment;
    },
    // Settled, not just success: a dismissed checkout still created (or
    // reused) a pending enrollment the UI should reflect.
    onSettled: (_data, _error, { courseId }) => {
      void queryClient.invalidateQueries({ queryKey: ENROLLMENTS_KEY });
      void queryClient.invalidateQueries({ queryKey: ['student', 'courses'] });
      // The course page's access level (and whether it carries lesson videos).
      void queryClient.invalidateQueries({ queryKey: ['student', 'course', courseId] });
    },
  });
}

export function useStudentUpcomingEvents() {
  return useQuery({
    queryKey: ['student', 'upcoming-events'],
    queryFn: async (): Promise<UpcomingEvent[]> => {
      try {
        const res = await apiRequest<{ events: EventDto[] }>('/api/events');
        const now = Date.now();
        return (res.events ?? [])
          .filter((e) => new Date(e.scheduledAt).getTime() >= now)
          .slice(0, 5)
          .map((e) => {
            const d = new Date(e.scheduledAt);
            return {
              id: e.id,
              title: e.title,
              dateLabel: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
              timeLabel: d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
              mode: e.venue ?? 'Online',
            };
          });
      } catch {
        return [];
      }
    },
  });
}

export function useStudentMentor() {
  return useQuery({
    queryKey: ['student', 'mentor'],
    queryFn: async (): Promise<MentorSummary> => {
      try {
        const res = await apiRequest<{ bookings: BookingDto[] }>('/api/bookings/mine');
        const first = res.bookings?.[0];
        if (!first) {
          return {
            name: 'No Mentor Assigned',
            title: 'Book a 1-on-1 session to connect',
            initials: 'MN',
            bookingId: null,
          };
        }
        const name = first.mentorEmail.split('@')[0] || 'Mentor';
        return {
          name,
          title: '1-on-1 Advisory Mentor',
          initials: name.slice(0, 2).toUpperCase(),
          bookingId: first.id,
          bookingTitle: first.title,
        };
      } catch {
        return {
          name: 'Mentor Advisory',
          title: 'Book a session from Mentor tab',
          initials: 'MA',
          bookingId: null,
        };
      }
    },
  });
}

export function useFeaturedEvent() {
  return useQuery({
    queryKey: ['student', 'featured-event'],
    queryFn: async (): Promise<FeaturedEvent> => {
      try {
        const res = await apiRequest<{ events: EventDto[] }>('/api/events');
        const upcoming = (res.events ?? []).find(
          (e) => new Date(e.scheduledAt).getTime() >= Date.now()
        ) ?? res.events?.[0];
        if (!upcoming) {
          return {
            tag: 'Events',
            title: 'No upcoming featured events',
            tagline: 'Check back soon for workshops & hackathons',
            description: 'Scheduled college and community events will appear here.',
            dateLabel: 'TBD',
            timeLabel: 'TBD',
            venue: 'Online',
            participants: '0 registered',
          };
        }
        const d = new Date(upcoming.scheduledAt);
        return {
          tag: upcoming.type ?? 'Event',
          title: upcoming.title,
          tagline: upcoming.collegeName ?? 'Forge Ecosystem Event',
          description: upcoming.description ?? 'Join this session to learn and collaborate.',
          dateLabel: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
          timeLabel: d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
          venue: upcoming.venue ?? 'Online',
          participants: `${upcoming.registeredCount ?? 0} registered`,
        };
      } catch {
        return {
          tag: 'Events',
          title: 'No upcoming featured events',
          tagline: 'Check back soon',
          description: 'Scheduled events will appear here.',
          dateLabel: 'TBD',
          timeLabel: 'TBD',
          venue: 'Online',
          participants: '0 registered',
        };
      }
    },
  });
}

export function useStudentActivity() {
  return useQuery({
    queryKey: ['student', 'activity'],
    queryFn: async (): Promise<ActivityItem[]> => {
      try {
        const res = await apiRequest<{ notifications: NotificationDto[] }>('/api/notifications');
        return (res.notifications ?? []).slice(0, 5).map((n) => ({
          id: n.id,
          title: n.title,
          subtitle: n.body ?? 'Platform update',
          timeAgo: new Date(n.createdAt).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
          }),
        }));
      } catch {
        return [];
      }
    },
  });
}

const WEEK_DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Monday–Sunday of the week containing `now`, at local midnight. */
function currentWeekDays(now = new Date()): Date[] {
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return Array.from(
    { length: 7 },
    (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i)
  );
}

function localDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function useWeeklyProgress() {
  return useQuery({
    queryKey: ['student', 'weekly-progress'],
    queryFn: async (): Promise<WeeklyProgress> => {
      const week = currentWeekDays();
      const dates = week.map(localDateKey);
      try {
        const enrollRes = await apiRequest<{ enrollments: EnrollmentDto[] }>('/api/enrollments/mine');
        const courseIds = Array.from(
          new Set(
            (enrollRes.enrollments ?? [])
              .filter((e) => e.status === 'active' || e.status === 'completed')
              .map((e) => e.courseId)
          )
        );

        if (courseIds.length === 0) {
          return {
            totalPercent: 0,
            changeLabel: 'No sessions yet',
            points: [0, 0, 0, 0, 0, 0, 0],
            dayLabels: WEEK_DAY_LABELS,
            dates,
          };
        }

        const results = await Promise.all(
          courseIds.map((courseId) =>
            apiRequest<{ attendance: AttendanceHistoryEntryDto[] }>(
              `/api/students/me/attendance?courseId=${encodeURIComponent(courseId)}`
            ).catch(() => ({ attendance: [] as AttendanceHistoryEntryDto[] }))
          )
        );

       // Count completed sessions. A completed session with no marked attendance
// (null) counts as absent, so it lowers the percentage.
const records = results
  .flatMap((r) => r.attendance ?? [])
  .filter((r) => r.status !== null || r.session.status === 'completed');
        const percentOf = (rows: typeof records) =>
          rows.length > 0
            ? Math.round((rows.filter((r) => r.status === 'present').length / rows.length) * 100)
            : 0;
        const present = records.filter((r) => r.status === 'present').length;

        // Each day's point is the attendance rate over sessions held up to the end of that day.
        const points = week.map((day) => {
          const endOfDay = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
          return percentOf(
            records.filter((r) => new Date(r.session.scheduledDate).getTime() < endOfDay)
          );
        });

        return {
          totalPercent: percentOf(records),
          changeLabel: records.length > 0 ? `${present}/${records.length} sessions` : 'No sessions yet',
          points,
          dayLabels: WEEK_DAY_LABELS,
          dates,
        };
      } catch {
        return {
          totalPercent: 0,
          changeLabel: 'No data yet',
          points: [0, 0, 0, 0, 0, 0, 0],
          dayLabels: WEEK_DAY_LABELS,
          dates,
        };
      }
    },
  });
}

export function useLearningStreak() {
  return useQuery({
    queryKey: ['student', 'streak'],
    queryFn: async (): Promise<LearningStreak> => {
      try {
        const stats = await apiRequest<StudentStats>('/api/student-stats/me');
        const days = stats.currentStreak ?? 0;
        return {
          days,
          weekPattern: Array.from({ length: 7 }, (_, i) => i < Math.min(days, 7)),
        };
      } catch {
        return {
          days: 0,
          weekPattern: [false, false, false, false, false, false, false],
        };
      }
    },
  });
}
// Citadel's real model only has 3 cycles (the 3-sprint investor-unlock rule)
// — there is no 4th sprint/phase label.
export const SPRINT_PHASE_LABELS = [
  'Ideation & Research',
  'Development & Prototyping',
  'Testing & Integration',
];

function sprintStatusToDisplay(
  status: TeamSprintsDto['sprints'][number]['status']
): Sprint['status'] {
  if (status === 'not_started') return 'upcoming';
  if (status === 'complete') return 'completed';
  return 'in_progress'; // in_progress | submitted | reviewed all read as "active" to the student
}

function formatDateRange(startIso: string, endIso: string): string {
  const fmt = (iso: string) =>
    new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${fmt(startIso)} – ${fmt(endIso)}`;
}

async function fetchMySprints(): Promise<TeamSprintsDto | null> {
  try {
    return await apiRequest<TeamSprintsDto>('/api/sprints/mine');
  } catch (err) {
    if (err instanceof ApiClientError && err.status === 404) {
      return null; // not on a Citadel team yet — a real, expected state
    }
    throw err;
  }
}

export function useSprints() {
  return useQuery({
    queryKey: ['student', 'sprints'],
    refetchInterval: 8000,
    queryFn: async () => {
      const data = await fetchMySprints();
      if (!data) return [];
      return data.sprints.map((sprint): Sprint => ({
        id: sprint.id,
        cycleNumber: sprint.cycleNumber,
        title: `Sprint Cycle ${sprint.cycleNumber}`,
        phase: SPRINT_PHASE_LABELS[sprint.cycleNumber - 1] ?? `Cycle ${sprint.cycleNumber}`,
        status: sprintStatusToDisplay(sprint.status),
        rawStatus: sprint.status,
        canSubmitMilestone: sprint.status === 'in_progress',
        progressPercent: sprint.progressPercent,
        dateRangeLabel: formatDateRange(sprint.startDate, sprint.endDate),
        tasks: sprint.tasks.map((task) => ({
          title: task.title,
          status: task.status,
          dueDate: task.dueDate,
          dueLabel: new Date(task.dueDate).toLocaleDateString(),
        })),
        submissions: data.submissionsBySprintId[sprint.id] ?? [],
        teamMembers: data.team.memberCount,
      }));
    },
  });
}

export function useCitadelDaysRemaining() {
  return useQuery({
    queryKey: ['student', 'citadel-days-remaining'],
    queryFn: async () => {
      const data = await fetchMySprints();
      const active = data?.sprints.find((sprint) => sprint.status !== 'complete');
      if (!active) return 0;
      const diffMs = new Date(active.endDate).getTime() - Date.now();
      return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
    },
  });
}

// Raw team+sprint+submission data for the Progress Report and Feedback pages
// — unlike useSprints() above, these are brand-new pages with no legacy
// display shape to preserve, so they consume the DTO directly.
const SPRINTS_KEY = ['student', 'sprints'];
const CITADEL_TEAM_KEY = ['student', 'citadel-team'];

export function useMyCitadelTeam() {
  return useQuery({
    queryKey: CITADEL_TEAM_KEY,
    queryFn: fetchMySprints,
    refetchInterval: 8000,
  });
}

export function useMyCertificates() {
  return useQuery({
    queryKey: ['student', 'certificates'],
    // Errors propagate: a failed load must not look like "no certificates yet".
    queryFn: () =>
      apiRequest<{ certificates: CertificateDto[] }>('/api/certificates/mine').then(
        (r) => r.certificates ?? []
      ),
  });
}

export function useSubmitMilestone() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      sprintId,
      artifactUrls,
      demoDate,
    }: {
      sprintId: string;
      artifactUrls: string[];
      demoDate?: string;
    }) =>
      apiRequest(`/api/sprints/${sprintId}/submissions`, {
        method: 'POST',
        body: { artifactUrls, demoDate },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SPRINTS_KEY });
      void queryClient.invalidateQueries({ queryKey: CITADEL_TEAM_KEY });
      void queryClient.invalidateQueries({ queryKey: ['student', 'stats'] });
      void queryClient.invalidateQueries({ queryKey: ['student', 'activity'] });
      void queryClient.invalidateQueries({ queryKey: ['mentor', 'teams-with-details'] });
    },
  });
}

export function useUpdateMilestoneSubmission() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      sprintId,
      submissionId,
      artifactUrls,
      demoDate,
    }: {
      sprintId: string;
      submissionId: string;
      artifactUrls: string[];
      demoDate?: string | null;
    }) =>
      apiRequest(`/api/sprints/${sprintId}/submissions/${submissionId}`, {
        method: 'PATCH',
        body: { artifactUrls, demoDate },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SPRINTS_KEY });
      void queryClient.invalidateQueries({ queryKey: CITADEL_TEAM_KEY });
      void queryClient.invalidateQueries({ queryKey: ['student', 'stats'] });
      void queryClient.invalidateQueries({ queryKey: ['student', 'activity'] });
      void queryClient.invalidateQueries({ queryKey: ['mentor', 'teams-with-details'] });
    },
  });
}

function formatOptimisticDueLabel(dueDate: string): string {
  const parsed = new Date(dueDate);
  return Number.isNaN(parsed.getTime()) ? dueDate : parsed.toLocaleDateString();
}

export function useReplaceSprintTasks() {
  const queryClient = useQueryClient();
  const saveQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const inFlightCountRef = useRef(0);

  return useMutation({
    mutationFn: ({
      sprintId,
      tasks,
    }: {
      sprintId: string;
      tasks: Array<{
        title: string;
        status: 'pending' | 'in_progress' | 'completed';
        dueDate: string;
      }>;
    }) => {
      // Serialize task updates so rapid consecutive clicks land in strict click order on remote Neon.
      const runSave = () =>
        apiRequest(`/api/sprints/${sprintId}/tasks`, {
          method: 'PUT',
          body: { tasks },
        });
      const queuedSave = saveQueueRef.current.then(runSave, runSave);
      saveQueueRef.current = queuedSave.catch(() => undefined);
      return queuedSave;
    },
    onMutate: async ({ sprintId, tasks }) => {
      inFlightCountRef.current += 1;
      await Promise.all([
        queryClient.cancelQueries({ queryKey: SPRINTS_KEY }),
        queryClient.cancelQueries({ queryKey: CITADEL_TEAM_KEY }),
      ]);

      const previousSprints = queryClient.getQueryData<Sprint[]>(SPRINTS_KEY);
      const previousCitadelTeam = queryClient.getQueryData<TeamSprintsDto | null>(CITADEL_TEAM_KEY);

      const completedCount = tasks.filter((task) => task.status === 'completed').length;
      const progressPercent = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

      queryClient.setQueryData<Sprint[]>(SPRINTS_KEY, (old) =>
        old?.map((sprint) => {
          if (sprint.id !== sprintId) return sprint;
          return {
            ...sprint,
            progressPercent,
            tasks: tasks.map((task) => {
              const matchedTask =
                sprint.tasks.find((existing) => existing.dueDate === task.dueDate && existing.title === task.title) ??
                sprint.tasks.find((existing) => existing.dueDate === task.dueDate);
              return {
                title: task.title,
                status: task.status,
                dueDate: task.dueDate,
                dueLabel: matchedTask?.dueLabel ?? formatOptimisticDueLabel(task.dueDate),
              };
            }),
          };
        })
      );

      queryClient.setQueryData<TeamSprintsDto | null>(CITADEL_TEAM_KEY, (old) => {
        if (!old) return old;
        return {
          ...old,
          sprints: old.sprints.map((sprint) =>
            sprint.id === sprintId
              ? {
                  ...sprint,
                  tasks: tasks.map((task) => ({ ...task })),
                  progressPercent,
                }
              : sprint
          ),
        };
      });

      return { previousSprints, previousCitadelTeam };
    },
    onError: (_err, _variables, context) => {
      if (inFlightCountRef.current > 1) return;
      if (context?.previousSprints !== undefined) {
        queryClient.setQueryData(SPRINTS_KEY, context.previousSprints);
      }
      if (context?.previousCitadelTeam !== undefined) {
        queryClient.setQueryData(CITADEL_TEAM_KEY, context.previousCitadelTeam);
      }
    },
    onSettled: () => {
      inFlightCountRef.current = Math.max(0, inFlightCountRef.current - 1);
      if (inFlightCountRef.current === 0) {
        void queryClient.invalidateQueries({ queryKey: SPRINTS_KEY });
        void queryClient.invalidateQueries({ queryKey: CITADEL_TEAM_KEY });
        void queryClient.invalidateQueries({ queryKey: ['student', 'stats'] });
        void queryClient.invalidateQueries({ queryKey: ['mentor', 'teams-with-details'] });
      }
    },
  });
}

function formatUpdatedLabel(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24));
  if (days <= 0) return 'Updated today';
  if (days === 1) return 'Updated 1d ago';
  if (days < 7) return `Updated ${days}d ago`;
  return `Updated ${Math.floor(days / 7)}w ago`;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function toProblemStatement(dto: ProblemStatementDto): ProblemStatement {
  return {
    id: dto.id,
    title: dto.title,
    description: dto.description,
    overview: dto.overview ?? '',
    tags: dto.tags,
    teamSize: dto.teamSize,
    durationLabel: `${dto.durationWeeks} Week${dto.durationWeeks === 1 ? '' : 's'}`,
    difficulty: capitalize(dto.difficulty) as ProblemStatement['difficulty'],
    status: capitalize(dto.status) as ProblemStatement['status'],
    featured: dto.featured,
    bookmarked: dto.bookmarked,
    isMine: dto.isMine,
    isShortlisted: dto.bookmarked,
    isCompleted: dto.status === 'closed',
    hasExpressedInterest: dto.interested,
    deliverables: dto.deliverables,
    updatedLabel: formatUpdatedLabel(dto.updatedAt),
  };
}

const PROBLEM_STATEMENTS_KEY = ['student', 'problem-statements'];

export function useProblemStatements() {
  return useQuery({
    queryKey: PROBLEM_STATEMENTS_KEY,
    queryFn: async () => {
      try {
        const r = await apiRequest<{ problemStatements: ProblemStatementDto[] }>(
          '/api/problem-statements'
        );
        return (r.problemStatements ?? []).map(toProblemStatement);
      } catch (err) {
        console.warn('Could not fetch problem statements, fallback to empty list:', err);
        return [];
      }
    },
  });
}

export function useToggleBookmark() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (problemStatementId: string) =>
      apiRequest<{ bookmarked: boolean }>(
        `/api/problem-statements/${problemStatementId}/bookmark`,
        {
          method: 'POST',
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PROBLEM_STATEMENTS_KEY });
    },
  });
}

export function useExpressInterest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (problemStatementId: string) =>
      apiRequest<void>(`/api/problem-statements/${problemStatementId}/interest`, {
        method: 'POST',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PROBLEM_STATEMENTS_KEY });
    },
  });
}

const MENTOR_SESSIONS_KEY = ['student', 'mentor-sessions'];

// No MentorProfile.name field exists (only userId/collegeId/expertise/bio) —
// the mentor's email stands in for a display name until one does.
function toMentorSession(booking: BookingDto): MentorSession {
  const start = new Date(booking.scheduledAt);
  const end = new Date(start.getTime() + booking.durationMinutes * 60_000);
  const fmtTime = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const isPast = end.getTime() < Date.now();
  const isCompleted = booking.status === 'completed' || isPast;

  return {
    id: booking.id,
    title: booking.title,
    mentorName: booking.mentorEmail,
    mentorTitle: 'Mentor',
    mentorBio: '',
    dateLabel: start.toLocaleDateString('en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }),
    dayLabel: start.getDate().toString(),
    monthLabel: start.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
    timeLabel: `${fmtTime(start)} – ${fmtTime(end)}`,
    scheduledAt: booking.scheduledAt,
    mode: booking.mode,
    status: isCompleted ? 'Completed' : 'Upcoming',
    agenda: booking.agenda,
    note: booking.note ?? '',
    meetingLink: booking.meetingLink ?? 'https://meet.google.com/forgeloom-mentor-1',
  };
}

export function useMentorSessions() {
  return useQuery({
    queryKey: MENTOR_SESSIONS_KEY,
    queryFn: async () => {
      try {
        const r = await apiRequest<{ bookings: BookingDto[] }>('/api/bookings/mine');
        return r.bookings.filter((b) => b.status !== 'cancelled').map(toMentorSession);
      } catch (err) {
        console.warn('Could not fetch bookings from API, using empty list fallback:', err);
        return [];
      }
    },
  });
}

export function useCreateBooking() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      counterpartEmail: string;
      title: string;
      scheduledAt: string;
      durationMinutes?: number;
      agenda?: string[];
    }) =>
      apiRequest<{ booking: BookingDto }>('/api/bookings', { method: 'POST', body: input }).then(
        (r) => r.booking
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: MENTOR_SESSIONS_KEY });
      void queryClient.invalidateQueries({ queryKey: ['student', 'mentor'] });
      void queryClient.invalidateQueries({ queryKey: ['mentor', 'bookings'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications', 'mine'] });
    },
  });
}
export function useRescheduleBooking() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ bookingId, scheduledAt }: { bookingId: string; scheduledAt: string }) =>
      apiRequest<{ booking: BookingDto }>(`/api/bookings/${bookingId}`, {
        method: 'PATCH',
        body: { scheduledAt, status: 'upcoming' },
      }).then((r) => r.booking),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: MENTOR_SESSIONS_KEY });
      void queryClient.invalidateQueries({ queryKey: ['student', 'mentor'] });
      void queryClient.invalidateQueries({ queryKey: ['mentor', 'bookings'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications', 'mine'] });
    },
  });
}

export function useSendBookingMessage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ bookingId, message }: { bookingId: string; message: string }) =>
      apiRequest<{ deliveredAt: string }>(`/api/bookings/${bookingId}/message`, {
        method: 'POST',
        body: { message },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications', 'mine'] });
    },
  });
}

export function useEvents() {
  return useQuery({
    queryKey: ['student', 'events'],
    queryFn: async (): Promise<EventItem[]> => {
      try {
        const res = await apiRequest<{ events: EventDto[] }>('/api/events');
        const now = Date.now();
        return (res.events ?? []).map((e) => {
          const d = new Date(e.scheduledAt);
          const isUpcoming = d.getTime() >= now;
          return {
            id: e.id,
            title: e.title,
            type: e.type,
            dayLabel: String(d.getDate()),
            monthLabel: d.toLocaleString('en-US', { month: 'short' }).toUpperCase(),
            timeLabel: d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
            location: e.venue ?? 'Online',
            status: isUpcoming ? 'upcoming' : 'completed',
            description: e.description ?? 'Campus & community session',
            whatToExpect: [
              `Type: ${e.type ?? 'Event'}`,
              `Hosted by ${e.collegeName ?? e.hostedByEmail}`,
            ],
            participants: `${e.registeredCount ?? 0} registered`,
          };
        });
      } catch {
        return [];
      }
    },
  });
}

type CalendarEntryItem = {
  id: string;
  title: string;
  subtitle: string;
  timeLabel: string;
  location: string;
  date: string;
  category: 'event' | 'course';
  categoryLabel: string;
  link?: string;
};
function eventToCalendarEntry(e: EventDto): CalendarEntryItem {
  const start = new Date(e.scheduledAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = start.getFullYear() + '-' + pad(start.getMonth() + 1) + '-' + pad(start.getDate());
  return {
    id: e.id,
    title: e.title,
    subtitle: e.collegeName ?? e.hostedByEmail,
    timeLabel: start.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
    location: e.venue ?? 'Online',
    date,
    category: 'event',
    categoryLabel: 'Event',
  };
}

export function useCalendarEntries() {
  return useQuery({
    queryKey: ['student', 'calendar-entries'],
    queryFn: async () => {
      const [eventResult, classroomResult] = await Promise.allSettled([
        apiRequest<{ events: EventDto[] }>('/api/events'),
        apiRequest<{ courses: StudentCourseClassroomDto[] }>('/api/students/me/classroom'),
      ]);
      const events = eventResult.status === 'fulfilled' ? eventResult.value.events.map(eventToCalendarEntry) : [];
      const classes: CalendarEntryItem[] = classroomResult.status === 'fulfilled'
        ? classroomResult.value.courses.flatMap((course) => course.sessions
            .filter(({ session }) => session.status !== 'cancelled')
            .map(({ session }) => {
              const start = new Date(session.scheduledDate);
              const end = session.endsAt ? new Date(session.endsAt) : null;
              const pad = (n: number) => String(n).padStart(2, '0');
              return {
                id: session.id,
                title: session.title ?? `Day ${session.dayNumber}`,
                subtitle: `${course.courseTitle}${session.batchName ? ` · ${session.batchName}` : ''}${session.description ? ` · ${session.description}` : ''}`,
                timeLabel: `${start.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}${end ? ` – ${end.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : ''}`,
                location: session.mode === 'offline'
                  ? 'In person'
                  : session.meetingPlatform?.replaceAll('_', ' ') ?? 'Online',
                date: `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`,
                category: 'course',
                categoryLabel: 'Class',
                link: session.meetingLink ?? undefined,
              };
            }))
        : [];
      return [...events, ...classes];
    },
  });
}

export function useCourseDetail(courseId: string | undefined) {
  return useQuery({
    queryKey: ['student', 'course', courseId],
    queryFn: () =>
      apiRequest<{ course: CourseDto }>(`/api/courses/${courseId}`).then((r) => r.course),
    enabled: Boolean(courseId),
  });
}

export function useCourseAttendance(studentId: string | undefined, courseId: string | undefined) {
  return useQuery({
    queryKey: ['student', 'attendance', courseId],
    queryFn: () =>
      apiRequest<{ attendance: AttendanceHistoryEntryDto[] }>(
        `/api/students/${studentId}/attendance?courseId=${courseId}`
      ).then((r) => r.attendance),
    enabled: Boolean(studentId) && Boolean(courseId),
  });
}

export function useVideoProgress(courseId: string | undefined) {
  return useQuery({
    queryKey: ['student', 'video-progress', courseId],
    queryFn: () =>
      apiRequest<{ progress: VideoProgressDto[] }>(`/api/video-progress?courseId=${courseId}`).then(
        (r) => r.progress
      ),
    enabled: Boolean(courseId),
  });
}

// Saving playback progress lives in features/course-player/hooks.ts
// (useLessonProgressReporter), which writes into this query's cache.

export function useCourseProgress(studentId: string | undefined, courseId: string | undefined) {
  return useQuery({
    queryKey: ['student', 'course-progress', studentId, courseId],
    queryFn: () =>
      apiRequest<{ progress: CourseProgressDto }>(
        `/api/students/${studentId}/course-progress?courseId=${courseId}`
      ).then((r) => r.progress),
    enabled: Boolean(studentId) && Boolean(courseId),
  });
}

export function useCourseAssessments(courseId: string | undefined) {
  return useQuery({
    queryKey: ['course', 'assessments', courseId],
    queryFn: () =>
      apiRequest<{ assessments: AssessmentDto[] }>(`/api/courses/${courseId}/assessments`).then(
        (r) => r.assessments
      ),
    enabled: Boolean(courseId),
  });
}
