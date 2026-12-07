import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';

// Prisma is fully mocked: these tests never open a database connection.
const db = vi.hoisted(() => ({
  course: { findUnique: vi.fn() },
  courseAdminProfile: { findUnique: vi.fn() },
  enrollment: { findMany: vi.fn() },
}));
vi.mock('../../config/prisma.js', () => ({ prisma: db }));

const { getCourseById } = await import('./course.service.js');
const { toCourseDto } = await import('./course.mapper.js');
const { canAccessLessonContent, resolveCourseViewerAccess } = await import('./courseAccess.js');

const VIDEO_ID = 'dQw4w9WgXcQ';

function course(status: 'draft' | 'published' | 'archived') {
  return {
    id: 'course-1',
    title: 'Course',
    description: null,
    createdBy: 'owner-profile',
    deliveryMode: 'online',
    durationHours: 1,
    durationDays: 1,
    price: new Prisma.Decimal(499),
    currency: 'INR',
    status,
    trainerId: 'trainer-1',
    createdAt: new Date(),
    updatedAt: new Date(),
    syllabus: [
      { id: 'd1', courseId: 'course-1', dayNumber: 1, title: 'Intro', description: null, youtubeVideoId: VIDEO_ID },
      { id: 'd2', courseId: 'course-1', dayNumber: 2, title: 'Reading', description: null, youtubeVideoId: null },
    ],
  };
}

/** What GET /api/courses/:id would send this viewer (mirrors the controller). */
async function viewAs(userId: string, enrollmentStatuses: string[], status: 'draft' | 'published' | 'archived' = 'published') {
  db.course.findUnique.mockResolvedValue(course(status));
  db.enrollment.findMany.mockResolvedValue(enrollmentStatuses.map((s) => ({ status: s })));
  const { course: found, access } = await getCourseById('course-1', { userId, role: 'student' });
  return toCourseDto(found as never, {
    lessonVideos: canAccessLessonContent(access) ? 'include' : 'withhold',
    viewerAccess: access,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  db.courseAdminProfile.findUnique.mockImplementation(async ({ where }) =>
    where.userId === 'owner-user' ? { id: 'owner-profile', userId: 'owner-user' } : null
  );
});

const videoIds = (dto: { syllabus: { youtubeVideoId?: string }[] }) =>
  dto.syllabus.map((d) => d.youtubeVideoId).filter(Boolean);

describe('lesson video access on GET /api/courses/:id (B6/B7)', () => {
  it('withholds video ids from a student who is not enrolled, but says which days have one', async () => {
    const dto = await viewAs('student-1', []);
    expect(dto.viewerAccess).toBe('none');
    expect(videoIds(dto)).toEqual([]);
    expect(dto.syllabus.map((d) => d.hasVideo)).toEqual([true, false]);
    expect(JSON.stringify(dto)).not.toContain(VIDEO_ID);
  });

  it('withholds video ids while payment is pending', async () => {
    const dto = await viewAs('student-1', ['pending_payment']);
    expect(dto.viewerAccess).toBe('pending_payment');
    expect(JSON.stringify(dto)).not.toContain(VIDEO_ID);
  });

  it('withholds video ids after a refund', async () => {
    const dto = await viewAs('student-1', ['refunded']);
    expect(dto.viewerAccess).toBe('none');
    expect(JSON.stringify(dto)).not.toContain(VIDEO_ID);
  });

  it.each(['active', 'completed'])('includes video ids for a %s enrollment', async (status) => {
    const dto = await viewAs('student-1', [status]);
    expect(dto.viewerAccess).toBe('enrolled');
    expect(videoIds(dto)).toEqual([VIDEO_ID]);
  });

  it('prefers an active enrollment over an older refunded one', async () => {
    const dto = await viewAs('student-1', ['refunded', 'active']);
    expect(dto.viewerAccess).toBe('enrolled');
  });

  it('includes video ids for the assigned trainer and the owning course admin', async () => {
    expect(videoIds(await viewAs('trainer-1', []))).toEqual([VIDEO_ID]);
    expect((await viewAs('owner-user', [])).viewerAccess).toBe('owner');
  });
});

describe('archived and draft visibility', () => {
  it('keeps an archived course open to enrolled students', async () => {
    const dto = await viewAs('student-1', ['completed'], 'archived');
    expect(videoIds(dto)).toEqual([VIDEO_ID]);
  });

  it('hides an archived course from pending, refunded and unrelated students', async () => {
    for (const statuses of [['pending_payment'], ['refunded'], []]) {
      await expect(viewAs('student-1', statuses, 'archived')).rejects.toMatchObject({ statusCode: 404 });
    }
  });

  it('shows a draft only to its owner', async () => {
    await expect(viewAs('trainer-1', [], 'draft')).rejects.toMatchObject({ statusCode: 404 });
    await expect(viewAs('student-1', ['active'], 'draft')).rejects.toMatchObject({ statusCode: 404 });
    expect((await viewAs('owner-user', [], 'draft')).viewerAccess).toBe('owner');
  });
});

describe('catalog listing DTO', () => {
  it('never carries video ids when withheld', () => {
    const dto = toCourseDto(course('published') as never, { lessonVideos: 'withhold' });
    expect(JSON.stringify(dto)).not.toContain(VIDEO_ID);
    expect(dto.viewerAccess).toBeUndefined();
  });
});

describe('resolveCourseViewerAccess', () => {
  it('ranks owner above trainer above enrollment', async () => {
    db.enrollment.findMany.mockResolvedValue([{ status: 'active' }]);
    const c = { ...course('published'), trainerId: 'owner-user' };
    expect(await resolveCourseViewerAccess(c as never, 'owner-user')).toBe('owner');
  });
});
