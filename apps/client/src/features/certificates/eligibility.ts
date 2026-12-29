import { OFFLINE_MIN_ATTENDANCE_PERCENT } from '@forge-loom/shared-types';
import type {
  CertificateEligibilityDto,
  CertificateEligibilityPolicy,
  CourseCompletionDto,
} from '@forge-loom/shared-types';

// Pure display logic for completion/eligibility — unit-tested
// (eligibility.unit.test.ts). The server decides eligibility; this only
// presents what it said.

export type IssueAction =
  { kind: 'issued' } | { kind: 'issue' } | { kind: 'blocked'; reasons: string[] };

/** What the issue control should offer for one roster entry. */
export function issueAction(eligibility: CertificateEligibilityDto): IssueAction {
  switch (eligibility.status) {
    case 'issued':
      return { kind: 'issued' };
    case 'eligible':
      return { kind: 'issue' };
    default:
      return {
        kind: 'blocked',
        reasons:
          eligibility.reasons.length > 0
            ? eligibility.reasons
            : ['Not eligible for a certificate yet.'],
      };
  }
}

/** "3 of 5 lessons completed" / "Attended 4 of 5 held sessions (80%)". */
export function completionLabel(
  completion: CourseCompletionDto,
  policy: CertificateEligibilityPolicy
): string {
  if (policy === 'offline_attendance') {
    const attendance = completion.attendance;
    if (!attendance || attendance.held === 0) return 'No sessions held yet';
    return `Attended ${attendance.attended} of ${attendance.held} held sessions (${attendance.percent}%)`;
  }
  if (completion.modulesTotal === 0) return 'No lessons yet';
  return `${completion.modulesCompleted} of ${completion.modulesTotal} lessons completed`;
}

/** The bar to draw: course progress for every course. Attendance is shown as text in completionLabel. */
export function completionPercent(
  completion: CourseCompletionDto,
  policy: CertificateEligibilityPolicy
): number {
  if (policy === 'offline_attendance') {
    return completion.attendance?.percent ?? 0;
  }
  return completion.percent;
}

export type StudentCertificateState =
  | { kind: 'issued'; certificateId: string }
  | { kind: 'eligible'; message: string }
  | { kind: 'in_progress'; message: string };

/** The student's own view of one course on the Certifications page. */
export function studentCertificateState(entry: {
  eligibility: CertificateEligibilityDto;
  completion: CourseCompletionDto;
  certificateId: string | null;
}): StudentCertificateState {
  if (entry.eligibility.status === 'issued' && entry.certificateId) {
    return { kind: 'issued', certificateId: entry.certificateId };
  }
  if (entry.eligibility.status === 'eligible') {
    return {
      kind: 'eligible',
      message:
        'You reached 80% course progress. Your certificate is being prepared.',
    };
  }
  if (entry.eligibility.policy === 'offline_attendance') {
    const attendance = entry.completion.attendance;
    return {
      kind: 'in_progress',
      message:
        attendance && attendance.remaining > 0
          ? `Attend at least ${OFFLINE_MIN_ATTENDANCE_PERCENT}% of sessions — ${attendance.remaining} still to come.`
          : `At least ${OFFLINE_MIN_ATTENDANCE_PERCENT}% attendance of held sessions is required.`,
    };
  }
  const remaining = entry.completion.modulesTotal - entry.completion.modulesCompleted;
  return {
    kind: 'in_progress',
    message:
      entry.completion.modulesTotal === 0
        ? 'This course has no lessons yet.'
        : `Finish ${remaining} more ${remaining === 1 ? 'lesson' : 'lessons'} to become eligible.`,
  };
}
