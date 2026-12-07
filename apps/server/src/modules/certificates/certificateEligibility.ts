import type { Enrollment } from '@prisma/client';
import { OFFLINE_MIN_ATTENDANCE_PERCENT } from '@forge-loom/shared-types';
import type {
  CertificateEligibilityDto,
  CertificateEligibilityPolicy,
  StudentCertificateStatusDto,
} from '@forge-loom/shared-types';
import { prisma } from '../../config/prisma.js';
import type { CourseWithSyllabus } from '../courses/courseAccess.js';
import {
  completionFrom,
  loadCompletions,
  type CourseCompletion,
} from '../progress/courseCompletion.js';

/**
 * Who may receive a certificate. Pure, so every rule is unit-tested.
 *
 *  - Already issued → "issued" (never a second one).
 *  - Enrollment must grant access (active or completed): no pending payments,
 *    no refunds.
 *  - Online: every lesson on the current syllabus complete (videos by
 *    verified watching, text lessons by "mark as read").
 *  - Offline: the attendance policy (courseCompletion.offlineAttendance) —
 *    at least OFFLINE_MIN_ATTENDANCE_PERCENT of held sessions attended
 *    (present/excused), at least one held, none still scheduled.
 *  - Assessments are not considered: there's no grade/result model to check.
 */
export interface EligibilityInput {
  deliveryMode: 'online' | 'offline';
  enrollmentStatus: Enrollment['status'];
  hasCertificate: boolean;
  completion: CourseCompletion;
}

export function evaluateEligibility(input: EligibilityInput): CertificateEligibilityDto {
  const policy: CertificateEligibilityPolicy =
    input.deliveryMode === 'offline' ? 'offline_attendance' : 'online_all_lessons';

  if (input.hasCertificate) {
    return { status: 'issued', policy, reasons: [] };
  }

  const reasons: string[] = [];
  if (input.enrollmentStatus === 'pending_payment') {
    reasons.push("The student hasn't completed payment for this course.");
  } else if (input.enrollmentStatus === 'refunded') {
    reasons.push('This enrollment was refunded.');
  }

  if (policy === 'online_all_lessons') {
    const { modulesCompleted, modulesTotal, isComplete } = input.completion;
    if (modulesTotal === 0) {
      reasons.push('This course has no lessons yet.');
    } else if (!isComplete) {
      reasons.push(
        `${modulesCompleted} of ${modulesTotal} lessons completed — every lesson must be finished first.`
      );
    }
  } else {
    reasons.push(...offlineReasons(input.completion));
  }

  return reasons.length > 0
    ? { status: 'not_eligible', policy, reasons }
    : { status: 'eligible', policy, reasons: [] };
}

function offlineReasons(completion: CourseCompletion): string[] {
  const attendance = completion.attendance;
  if (!attendance || attendance.held === 0) {
    return ['No sessions have been held yet.'];
  }
  const reasons: string[] = [];
  if (attendance.remaining > 0) {
    reasons.push(
      `${attendance.remaining} ${attendance.remaining === 1 ? 'session is' : 'sessions are'} still scheduled — eligibility is decided once every session has been held or cancelled.`
    );
  }
  if (attendance.attended * 100 < OFFLINE_MIN_ATTENDANCE_PERCENT * attendance.held) {
    reasons.push(
      `Attended ${attendance.attended} of ${attendance.held} held sessions (${attendance.percent}%) — at least ${OFFLINE_MIN_ATTENDANCE_PERCENT}% is required.`
    );
  }
  return reasons;
}

export interface EnrollmentEligibility {
  completion: CourseCompletion;
  eligibility: CertificateEligibilityDto;
  certificate: { id: string; issuedAt: Date } | null;
}

/** Completion + eligibility for several enrollments on ONE course, in a few queries. */
export async function loadEnrollmentEligibility(
  course: CourseWithSyllabus,
  enrollments: Pick<Enrollment, 'id' | 'studentId' | 'status'>[]
): Promise<Map<string, EnrollmentEligibility>> {
  const completions = await loadCompletions(course, [
    ...new Set(enrollments.map((e) => e.studentId)),
  ]);
  const certificates =
    enrollments.length > 0
      ? await prisma.certificate.findMany({
          where: { enrollmentId: { in: enrollments.map((e) => e.id) } },
          select: { id: true, enrollmentId: true, issuedAt: true },
        })
      : [];
  const certificateByEnrollment = new Map(certificates.map((c) => [c.enrollmentId, c]));

  return new Map(
    enrollments.map((enrollment) => {
      const completion =
        completions.get(enrollment.studentId) ?? completionFrom(0, course.syllabus.length);
      const certificate = certificateByEnrollment.get(enrollment.id);
      return [
        enrollment.id,
        {
          completion,
          eligibility: evaluateEligibility({
            deliveryMode: course.deliveryMode,
            enrollmentStatus: enrollment.status,
            hasCertificate: Boolean(certificate),
            completion,
          }),
          certificate: certificate ? { id: certificate.id, issuedAt: certificate.issuedAt } : null,
        },
      ];
    })
  );
}

/**
 * The student's own view: completion and certificate status for each course
 * they're enrolled in (active or completed). Duplicate enrollments for one
 * course (possible in legacy data) collapse to the most relevant one: the one
 * holding a certificate, else a completed one, else the newest.
 */
export async function listStudentCertificateStatus(
  studentId: string
): Promise<StudentCertificateStatusDto[]> {
  const enrollments = await prisma.enrollment.findMany({
    where: { studentId, status: { in: ['active', 'completed'] } },
    include: { course: { include: { syllabus: true } }, certificate: { select: { id: true } } },
    orderBy: { createdAt: 'desc' },
  });

  const rank = (e: (typeof enrollments)[number]) =>
    e.certificate ? 2 : e.status === 'completed' ? 1 : 0;
  const byCourse = new Map<string, (typeof enrollments)[number]>();
  for (const enrollment of enrollments) {
    const kept = byCourse.get(enrollment.courseId);
    if (!kept || rank(enrollment) > rank(kept)) byCourse.set(enrollment.courseId, enrollment);
  }

  const result: StudentCertificateStatusDto[] = [];
  for (const enrollment of byCourse.values()) {
    const { course } = enrollment;
    const details = (await loadEnrollmentEligibility(course, [enrollment])).get(enrollment.id);
    if (!details) continue;
    result.push({
      enrollmentId: enrollment.id,
      courseId: course.id,
      courseTitle: course.title,
      deliveryMode: course.deliveryMode,
      enrollmentStatus: enrollment.status === 'completed' ? 'completed' : 'active',
      completion: details.completion,
      eligibility: details.eligibility,
      certificateId: details.certificate?.id ?? null,
    });
  }
  return result;
}
