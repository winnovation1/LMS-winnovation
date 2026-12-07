import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import { coursePriceProblem } from '@forge-loom/shared-types';

// Prisma is fully mocked: these tests never open a database connection.
const db = vi.hoisted(() => ({
  courseAdminProfile: { findUnique: vi.fn() },
  course: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), findUniqueOrThrow: vi.fn() },
  user: { findFirst: vi.fn() },
  $transaction: vi.fn(),
}));
vi.mock('../../config/prisma.js', () => ({ prisma: db }));

const { createCourse, updateCourse, updateCourseStatus } = await import('./course.service.js');

describe('coursePriceProblem (shared by editor and server)', () => {
  it.each([0, 1, 1.5, 499, 99_999_999.99])('accepts ₹%s', (price) => {
    expect(coursePriceProblem(price, 'INR')).toBeNull();
  });

  it.each([0.01, 0.5, 0.99])('rejects ₹%s — below the ₹1.00 gateway minimum', (price) => {
    expect(coursePriceProblem(price, 'INR')).toMatch(/at least INR 1\.00/);
  });

  it('treats the currency code case-insensitively', () => {
    expect(coursePriceProblem(0.5, ' inr ')).not.toBeNull();
  });

  it('rejects negative and non-finite prices', () => {
    expect(coursePriceProblem(-1, 'INR')).not.toBeNull();
    expect(coursePriceProblem(Number.NaN, 'INR')).not.toBeNull();
  });

  it('only allows paid courses in a currency the payment gateway is set up for', () => {
    expect(coursePriceProblem(10, 'USD')).toMatch(/must be priced in INR/);
    expect(coursePriceProblem(500, 'JPY')).toMatch(/must be priced in INR/);
    expect(coursePriceProblem(10, '')).toMatch(/must be priced in INR/);
    expect(coursePriceProblem(10, 'inr')).toBeNull();
  });

  it('does not restrict the currency of a free course (it never reaches the gateway)', () => {
    expect(coursePriceProblem(0, 'USD')).toBeNull();
  });
});

describe('paid courses in unsupported currencies (server)', () => {
  it('refuses to create a paid USD course', async () => {
    db.courseAdminProfile.findUnique.mockResolvedValue({ id: 'admin-profile' });
    await expect(
      createCourse('admin-1', { ...baseInput, price: 10, currency: 'USD' })
    ).rejects.toMatchObject({ statusCode: 400, message: expect.stringMatching(/INR/) });
    expect(db.course.create).not.toHaveBeenCalled();
  });
});

const baseInput = {
  title: 'Course',
  deliveryMode: 'online' as const,
  durationHours: 1,
  durationDays: 1,
};

function storedCourse(price: number, status: 'draft' | 'published' = 'draft', currency = 'INR') {
  return {
    id: 'course-1',
    createdBy: 'profile-1',
    status,
    price: new Prisma.Decimal(price),
    currency,
    trainerId: null,
    syllabus: [{ id: 'd1', dayNumber: 1, title: 'Day 1', youtubeVideoId: null }],
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  db.courseAdminProfile.findUnique.mockResolvedValue({ id: 'profile-1', userId: 'admin-1' });
  db.course.create.mockImplementation(async ({ data }) => ({ id: 'course-1', ...data }));
  db.$transaction.mockImplementation(async (fn: (tx: typeof db) => unknown) => fn(db));
});

describe('course price enforcement on the server', () => {
  it('refuses to create a course priced between ₹0 and ₹1', async () => {
    await expect(createCourse('admin-1', { ...baseInput, price: 0.5 })).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(db.course.create).not.toHaveBeenCalled();
  });

  it('creates free and ₹1 courses', async () => {
    await createCourse('admin-1', { ...baseInput, price: 0 });
    await createCourse('admin-1', { ...baseInput, price: 1 });
    expect(db.course.create).toHaveBeenCalledTimes(2);
  });

  it('checks the effective price when only the currency changes', async () => {
    db.course.findUnique.mockResolvedValue(storedCourse(0.5, 'draft', 'USD'));
    await expect(updateCourse('admin-1', 'course-1', { currency: 'INR' })).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it('refuses to lower a price below the minimum', async () => {
    db.course.findUnique.mockResolvedValue(storedCourse(499));
    await expect(updateCourse('admin-1', 'course-1', { price: 0.25 })).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(db.course.update).not.toHaveBeenCalled();
  });

  it('refuses to publish a legacy course saved with an unpayable price', async () => {
    db.course.findUnique.mockResolvedValue(storedCourse(0.5));
    await expect(updateCourseStatus('admin-1', 'course-1', 'published')).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(db.course.update).not.toHaveBeenCalled();
  });
});
