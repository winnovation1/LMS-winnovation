import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';

// Prisma is fully mocked: these tests never open a database connection.
const db = vi.hoisted(() => ({
  course: { findMany: vi.fn(), count: vi.fn() },
}));
vi.mock('../../config/prisma.js', () => ({ prisma: db }));

const { buildCatalogQuery, catalogWhere, decodeCatalogCursor, encodeCatalogCursor } =
  await import('./catalogQuery.js');
const { listPublishedCourses } = await import('./course.service.js');
const { list } = await import('./course.controller.js');
const { listCoursesQuerySchema } = await import('./course.validation.js');

const VIDEO_ID = 'dQw4w9WgXcQ';

function row(n: number, overrides: Record<string, unknown> = {}) {
  return {
    id: `course-${n}`,
    title: `Course ${n}`,
    description: null,
    createdBy: 'admin-profile',
    deliveryMode: 'online',
    durationHours: 10,
    durationDays: n,
    price: new Prisma.Decimal(n * 100),
    currency: 'INR',
    status: 'published',
    trainerId: 'trainer-1',
    createdAt: new Date(Date.UTC(2026, 0, n)),
    updatedAt: new Date(),
    syllabus: [
      {
        id: `d${n}`,
        courseId: `course-${n}`,
        dayNumber: 1,
        title: 'Intro',
        description: null,
        youtubeVideoId: VIDEO_ID,
      },
    ],
    courseAdmin: { name: 'Data Academy', department: 'Engineering' },
    trainer: { trainerProfile: { expertise: ['SQL'] } },
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  db.course.count.mockResolvedValue(0);
  db.course.findMany.mockResolvedValue([]);
});

describe('query validation', () => {
  it('trims the search, caps its length, and rejects unknown sorts/filters', () => {
    expect(listCoursesQuerySchema.parse({ q: '  sql  ' }).q).toBe('sql');
    expect(() => listCoursesQuerySchema.parse({ q: 'x'.repeat(101) })).toThrow();
    expect(() => listCoursesQuerySchema.parse({ sort: 'popular' })).toThrow();
    expect(() => listCoursesQuerySchema.parse({ price: 'cheap' })).toThrow();
    expect(() => listCoursesQuerySchema.parse({ limit: '51' })).toThrow();
  });
});

describe('catalogWhere', () => {
  it('always limits to published courses', () => {
    expect(catalogWhere({})).toEqual({ AND: [{ status: 'published' }] });
  });

  it('searches title and description case-insensitively, and applies filters', () => {
    expect(catalogWhere({ q: 'sql', deliveryMode: 'online', price: 'free' })).toEqual({
      AND: [
        { status: 'published' },
        { deliveryMode: 'online' },
        { price: 0 },
        {
          OR: [
            { title: { contains: 'sql', mode: 'insensitive' } },
            { description: { contains: 'sql', mode: 'insensitive' } },
          ],
        },
      ],
    });
    expect(catalogWhere({ price: 'paid' }).AND).toContainEqual({ price: { gt: 0 } });
  });

  it('ignores a blank search', () => {
    expect(catalogWhere({ q: '   ' })).toEqual({ AND: [{ status: 'published' }] });
  });
});

describe('buildCatalogQuery', () => {
  it('defaults to newest first, with an id tie-breaker, fetching one extra row', () => {
    expect(buildCatalogQuery({})).toMatchObject({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 13,
      limit: 12,
      sort: 'newest',
    });
  });

  it.each([
    ['price_asc', [{ price: 'asc' }, { id: 'asc' }]],
    ['price_desc', [{ price: 'desc' }, { id: 'desc' }]],
    ['title_asc', [{ title: 'asc' }, { id: 'asc' }]],
    ['duration_asc', [{ durationDays: 'asc' }, { id: 'asc' }]],
  ] as const)('sort %s', (sort, orderBy) => {
    expect(buildCatalogQuery({ sort }).orderBy).toEqual(orderBy);
  });

  it('continues strictly after the cursor, breaking ties on id (no skips, no repeats)', () => {
    const cursor = encodeCatalogCursor('price_asc', row(3));
    expect(buildCatalogQuery({ sort: 'price_asc', cursor }).where).toEqual({
      AND: [
        { AND: [{ status: 'published' }] },
        { OR: [{ price: { gt: '300' } }, { price: '300', id: { gt: 'course-3' } }] },
      ],
    });
  });

  it('descending sorts continue with lt, and dates round-trip', () => {
    const cursor = encodeCatalogCursor('newest', row(5));
    const where = buildCatalogQuery({ cursor }).where as { AND: [unknown, { OR: unknown[] }] };
    expect(where.AND[1].OR).toEqual([
      { createdAt: { lt: new Date(Date.UTC(2026, 0, 5)) } },
      { createdAt: new Date(Date.UTC(2026, 0, 5)), id: { lt: 'course-5' } },
    ]);
  });
});

describe('cursor decoding', () => {
  it('rejects garbage, tampered values and a cursor from another sort', () => {
    expect(() => decodeCatalogCursor('not-a-cursor', 'newest')).toThrow(/cursor/);
    const priceCursor = encodeCatalogCursor('price_asc', row(1));
    expect(() => decodeCatalogCursor(priceCursor, 'newest')).toThrow(/cursor/);
    const tampered = Buffer.from(
      JSON.stringify({ s: 'price_asc', v: '1; DROP', id: 'x' })
    ).toString('base64url');
    expect(() => decodeCatalogCursor(tampered, 'price_asc')).toThrow(/cursor/);
    try {
      decodeCatalogCursor('not-a-cursor', 'newest');
    } catch (err) {
      expect(err).toMatchObject({ statusCode: 400 });
    }
  });
});

describe('listPublishedCourses (beyond the old 50-course limit)', () => {
  it('returns a page, a cursor for the next one, and the total across all pages', async () => {
    db.course.findMany.mockResolvedValue([row(1), row(2), row(3)]);
    db.course.count.mockResolvedValue(75);
    const page = await listPublishedCourses({ limit: 2 });
    expect(page.courses.map((c) => c.id)).toEqual(['course-1', 'course-2']);
    expect(page.total).toBe(75);
    expect(page.nextCursor).toBe(encodeCatalogCursor('newest', row(2)));
    // The count ignores the cursor, so the total doesn't shrink page by page.
    expect(db.course.count).toHaveBeenCalledWith({ where: { AND: [{ status: 'published' }] } });
  });

  it('has no next cursor on the last page', async () => {
    db.course.findMany.mockResolvedValue([row(1)]);
    db.course.count.mockResolvedValue(1);
    expect((await listPublishedCourses({ limit: 2 })).nextCursor).toBeNull();
  });
});

describe('GET /api/catalog response', () => {
  it('never carries video ids or a trainer email, but says which days have video and who runs it', async () => {
    db.course.findMany.mockResolvedValue([row(1)]);
    db.course.count.mockResolvedValue(1);
    const res = { json: vi.fn() };
    await list({ query: {} } as never, res as never);
    const body = res.json.mock.calls[0]![0];

    expect(JSON.stringify(body)).not.toContain(VIDEO_ID);
    expect(JSON.stringify(body)).not.toContain('@');
    expect(body.courses[0].syllabus[0]).toMatchObject({ hasVideo: true });
    expect(body.courses[0].syllabus[0].youtubeVideoId).toBeUndefined();
    expect(body.courses[0].publicInfo).toEqual({
      offeredBy: { name: 'Data Academy', department: 'Engineering' },
      trainer: { assigned: true, expertise: ['SQL'] },
    });
    expect(body).toMatchObject({ total: 1, nextCursor: null });
  });

  it('reports a course without a trainer as unassigned', async () => {
    db.course.findMany.mockResolvedValue([
      row(1, { trainerId: null, trainer: null, courseAdmin: null }),
    ]);
    db.course.count.mockResolvedValue(1);
    const res = { json: vi.fn() };
    await list({ query: {} } as never, res as never);
    expect(res.json.mock.calls[0]![0].courses[0].publicInfo).toEqual({
      offeredBy: null,
      trainer: { assigned: false, expertise: [] },
    });
  });
});
