import { beforeEach, describe, expect, it, vi } from 'vitest';

// Prisma is fully mocked: these tests never open a database connection.
const db = vi.hoisted(() => ({
  videoProgress: { findMany: vi.fn() },
  courseSession: { findMany: vi.fn() },
  attendanceRecord: { findMany: vi.fn() },
  certificate: { findMany: vi.fn() },
  enrollment: { findMany: vi.fn() },
}));
vi.mock('../../config/prisma.js', () => ({ prisma: db }));

const { evaluateEligibility, loadEnrollmentEligibility, listStudentCertificateStatus } =
  await import('./certificateEligibility.js');

const DONE = { modulesCompleted: 3, modulesTotal: 3, percent: 100, isComplete: true };
const HALF = { modulesCompleted: 1, modulesTotal: 2, percent: 50, isComplete: false };
const EMPTY = { modulesCompleted: 0, modulesTotal: 0, percent: 0, isComplete: false };

function course(deliveryMode: 'online' | 'offline', days: number, id = 'course-1') {
  return {
    id,
    title: `Title ${id}`,
    deliveryMode,
    syllabus: Array.from({ length: days }, (_, i) => ({ dayNumber: i + 1 })),
  } as never;
}

beforeEach(() => {
  vi.resetAllMocks();
  db.videoProgress.findMany.mockResolvedValue([]);
  db.courseSession.findMany.mockResolvedValue([]);
  db.attendanceRecord.findMany.mockResolvedValue([]);
  db.certificate.findMany.mockResolvedValue([]);
});

describe('evaluateEligibility', () => {
  const online = (overrides: Partial<Parameters<typeof evaluateEligibility>[0]> = {}) =>
    evaluateEligibility({
      deliveryMode: 'online',
      enrollmentStatus: 'active',
      hasCertificate: false,
      completion: DONE,
      ...overrides,
    });

  it('online: eligible at 80% progress and above', () => {
    expect(online()).toEqual({ status: 'eligible', policy: 'online_all_lessons', reasons: [] });
  });

  it('online: an enrollment already completed (through progress) is still eligible until issued', () => {
    expect(online({ enrollmentStatus: 'completed' }).status).toBe('eligible');
  });

  it('online: not eligible below 80% progress, and says how many', () => {
    expect(online({ completion: HALF })).toEqual({
      status: 'not_eligible',
      policy: 'online_all_lessons',
      reasons: ['1 of 2 lessons completed (50%) - at least 80% course progress is required.'],
    });
  });

  it('online: exactly 80% is eligible', () => {
    expect(online({ completion: { modulesCompleted: 4, modulesTotal: 5, percent: 80, isComplete: false } }).status).toBe('eligible');
  });

  it('online: a course with no lessons is never eligible', () => {
    expect(online({ completion: EMPTY }).reasons).toEqual(['This course has no lessons yet.']);
  });

  it('pending payment and refunds are refused, even with every lesson done', () => {
    expect(online({ enrollmentStatus: 'pending_payment' })).toMatchObject({
      status: 'not_eligible',
      reasons: [expect.stringContaining('payment')],
    });
    expect(online({ enrollmentStatus: 'refunded' })).toMatchObject({
      status: 'not_eligible',
      reasons: [expect.stringContaining('refunded')],
    });
  });

  it('lists every reason at once', () => {
    expect(online({ enrollmentStatus: 'pending_payment', completion: HALF }).reasons).toHaveLength(
      2
    );
  });

  it('an issued certificate wins over everything (never "eligible" twice)', () => {
    expect(online({ hasCertificate: true, completion: HALF })).toEqual({
      status: 'issued',
      policy: 'online_all_lessons',
      reasons: [],
    });
  });

  describe('offline attendance policy', () => {
    const attendance = (attended: number, held: number, remaining = 0) => {
      const percent = held > 0 ? Math.floor((attended / held) * 100) : 0;
      const meetsThreshold = held > 0 && remaining === 0 && attended * 100 >= 80 * held;
      return {
        modulesCompleted: attended,
        modulesTotal: held + remaining,
        percent,
        isComplete: meetsThreshold,
        attendance: { attended, held, remaining, percent, meetsThreshold },
      };
    };
    const offline = (
      completion: ReturnType<typeof attendance>,
      enrollmentStatus: 'active' | 'pending_payment' = 'active'
    ) =>
      evaluateEligibility({
        deliveryMode: 'offline',
        enrollmentStatus,
        hasCertificate: false,
        completion,
      });

    it('eligible at 80% of held sessions once nothing is scheduled', () => {
      expect(offline(attendance(4, 5))).toEqual({
        status: 'eligible',
        policy: 'offline_attendance',
        reasons: [],
      });
    });

    it('below 80% is refused with the attendance figures', () => {
      expect(offline(attendance(3, 5))).toEqual({
        status: 'not_eligible',
        policy: 'offline_attendance',
        reasons: ['Attended 3 of 5 held sessions (60%) - at least 80% course progress is required.'],
      });
    });

    it('zero held sessions is refused', () => {
      expect(offline(attendance(0, 0)).reasons).toEqual(['No sessions have been held yet.']);
    });

    it('refused while sessions are still scheduled, even at 100% so far', () => {
      expect(offline(attendance(2, 2, 3)).reasons).toEqual([
        '3 sessions are still scheduled — eligibility is decided once every session has been held or cancelled.',
      ]);
    });

    it('payment still matters', () => {
      expect(offline(attendance(5, 5), 'pending_payment').status).toBe('not_eligible');
    });
  });
});

describe('loadEnrollmentEligibility', () => {
  it('combines completion and existing certificates per enrollment', async () => {
    const done = (studentId: string, dayNumber: number) => ({
      studentId,
      dayNumber,
      completed: true,
      durationSeconds: 0,
    });
    db.videoProgress.findMany.mockResolvedValue([done('a', 1), done('a', 2), done('b', 1)]);
    db.certificate.findMany.mockResolvedValue([
      { id: 'cert-c', enrollmentId: 'enr-c', issuedAt: new Date('2026-12-01T00:00:00Z') },
    ]);
    const result = await loadEnrollmentEligibility(course('online', 2), [
      { id: 'enr-a', studentId: 'a', status: 'active' },
      { id: 'enr-b', studentId: 'b', status: 'active' },
      // Legacy: completed enrollment with a certificate, progress rows long gone.
      { id: 'enr-c', studentId: 'c', status: 'completed' },
    ]);
    expect(result.get('enr-a')?.eligibility.status).toBe('eligible');
    expect(result.get('enr-b')?.eligibility).toMatchObject({ status: 'not_eligible' });
    expect(result.get('enr-c')).toMatchObject({
      eligibility: { status: 'issued' },
      certificate: { id: 'cert-c' },
    });
  });

  it('makes no certificate query for an empty roster', async () => {
    const result = await loadEnrollmentEligibility(course('online', 2), []);
    expect(result.size).toBe(0);
    expect(db.certificate.findMany).not.toHaveBeenCalled();
  });
});

describe('listStudentCertificateStatus', () => {
  it("collapses duplicate enrollments to the one holding the certificate and reports each course's status", async () => {
    db.enrollment.findMany.mockResolvedValue([
      {
        id: 'dup-new',
        courseId: 'c1',
        studentId: 's',
        status: 'active',
        course: course('online', 1, 'c1'),
        certificate: null,
      },
      {
        id: 'dup-old',
        courseId: 'c1',
        studentId: 's',
        status: 'completed',
        course: course('online', 1, 'c1'),
        certificate: { id: 'cert-1' },
      },
      {
        id: 'enr-2',
        courseId: 'c2',
        studentId: 's',
        status: 'active',
        course: course('online', 2, 'c2'),
        certificate: null,
      },
    ]);
    db.certificate.findMany.mockImplementation(async ({ where }) =>
      where.enrollmentId.in.includes('dup-old')
        ? [{ id: 'cert-1', enrollmentId: 'dup-old', issuedAt: new Date() }]
        : []
    );
    db.videoProgress.findMany.mockResolvedValue([]);

    const result = await listStudentCertificateStatus('s');
    expect(db.enrollment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { studentId: 's', status: { in: ['active', 'completed'] } },
      })
    );
    expect(result).toHaveLength(2);
    expect(result.find((r) => r.courseId === 'c1')).toMatchObject({
      enrollmentId: 'dup-old',
      certificateId: 'cert-1',
      eligibility: { status: 'issued' },
    });
    expect(result.find((r) => r.courseId === 'c2')).toMatchObject({
      certificateId: null,
      completion: { modulesCompleted: 0, modulesTotal: 2 },
      eligibility: { status: 'not_eligible' },
    });
  });
});
