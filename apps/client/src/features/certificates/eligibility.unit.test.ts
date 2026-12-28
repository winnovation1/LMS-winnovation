import { describe, expect, it } from 'vitest';
import type { CertificateEligibilityDto, CourseCompletionDto } from '@forge-loom/shared-types';
import {
  completionLabel,
  completionPercent,
  issueAction,
  studentCertificateState,
} from './eligibility';

const online = (status: CertificateEligibilityDto['status'], reasons: string[] = []) => ({
  status,
  policy: 'online_all_lessons' as const,
  reasons,
});
const offline = (status: CertificateEligibilityDto['status'], reasons: string[] = []) => ({
  status,
  policy: 'offline_attendance' as const,
  reasons,
});

const lessons = (done: number, total: number): CourseCompletionDto => ({
  modulesCompleted: done,
  modulesTotal: total,
  percent: total ? Math.floor((done / total) * 100) : 0,
  isComplete: total > 0 && done >= total,
});
const attendance = (attended: number, held: number, remaining = 0): CourseCompletionDto => {
  const percent = held ? Math.floor((attended / held) * 100) : 0;
  const meetsThreshold = held > 0 && remaining === 0 && attended * 100 >= 80 * held;
  return {
    modulesCompleted: attended,
    modulesTotal: 10,
    percent: attended * 10,
    isComplete: meetsThreshold,
    attendance: { attended, held, remaining, percent, meetsThreshold },
  };
};

describe('issueAction', () => {
  it('offers issuing only when the server says eligible', () => {
    expect(issueAction(online('eligible'))).toEqual({ kind: 'issue' });
    expect(issueAction(offline('eligible'))).toEqual({ kind: 'issue' });
    expect(issueAction(online('issued'))).toEqual({ kind: 'issued' });
    expect(issueAction(offline('not_eligible', ['Attended 3 of 5']))).toEqual({
      kind: 'blocked',
      reasons: ['Attended 3 of 5'],
    });
  });

  it('always gives a reason when blocked', () => {
    expect(issueAction(online('not_eligible'))).toMatchObject({
      kind: 'blocked',
      reasons: [expect.any(String)],
    });
  });
});

describe('completionLabel / completionPercent', () => {
  it('online shows lessons and lesson progress', () => {
    expect(completionLabel(lessons(2, 5), 'online_all_lessons')).toBe('2 of 5 lessons completed');
    expect(completionPercent(lessons(2, 5), 'online_all_lessons')).toBe(40);
    expect(completionLabel(lessons(0, 0), 'online_all_lessons')).toBe('No lessons yet');
  });

  it('offline labels attendance of HELD sessions, while the bar shows progress through the syllabus', () => {
    expect(completionLabel(attendance(4, 5), 'offline_attendance')).toBe(
      'Attended 4 of 5 held sessions (80%)'
    );
    expect(completionPercent(attendance(4, 5), 'offline_attendance')).toBe(40);
    expect(completionLabel(attendance(0, 0, 3), 'offline_attendance')).toBe('No sessions held yet');
  });
});

describe('studentCertificateState', () => {
  it('shows remaining lessons while in progress', () => {
    expect(
      studentCertificateState({
        eligibility: online('not_eligible'),
        completion: lessons(3, 4),
        certificateId: null,
      })
    ).toEqual({ kind: 'in_progress', message: 'Finish 1 more lesson to become eligible.' });
  });

  it('says it is waiting for issuance once eligible — never that a certificate exists', () => {
    expect(
      studentCertificateState({
        eligibility: online('eligible'),
        completion: lessons(4, 4),
        certificateId: null,
      }).kind
    ).toBe('eligible');
  });

  it('an offline student meeting the attendance policy is eligible too', () => {
    expect(
      studentCertificateState({
        eligibility: offline('eligible'),
        completion: attendance(4, 5),
        certificateId: null,
      }).kind
    ).toBe('eligible');
  });

  it('an offline student with sessions to come is told the attendance requirement', () => {
    expect(
      studentCertificateState({
        eligibility: offline('not_eligible'),
        completion: attendance(2, 2, 3),
        certificateId: null,
      })
    ).toEqual({
      kind: 'in_progress',
      message: 'Attend at least 80% of sessions — 3 still to come.',
    });
  });

  it('reports issued only with a certificate id', () => {
    expect(
      studentCertificateState({
        eligibility: online('issued'),
        completion: lessons(3, 4),
        certificateId: 'cert-1',
      })
    ).toEqual({ kind: 'issued', certificateId: 'cert-1' });
  });
});
