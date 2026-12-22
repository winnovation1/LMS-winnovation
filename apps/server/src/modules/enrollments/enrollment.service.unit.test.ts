import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';

// Prisma, Razorpay and session generation are mocked: no database, no network.
const db = vi.hoisted(() => ({
  $transaction: vi.fn(),
  $executeRaw: vi.fn(),
  course: { findFirst: vi.fn(), findUnique: vi.fn() },
  enrollment: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    findUniqueOrThrow: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  // Paid enrollments mark the matching approved trainer request as paid.
  trainerEnrollmentRequest: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
}));
vi.mock('../../config/prisma.js', () => ({ prisma: db }));

const razorpay = vi.hoisted(() => ({
  createRazorpayOrder: vi.fn(),
  fetchRazorpayOrder: vi.fn(),
  orderHasLivePayment: vi.fn(),
  verifyRazorpaySignature: vi.fn(),
}));
vi.mock('./razorpay.client.js', () => razorpay);

const sessions = vi.hoisted(() => ({ ensureSessionsForCourse: vi.fn() }));
vi.mock('../sessions/session.service.js', () => sessions);

const { createEnrollment, verifyEnrollmentPayment } = await import('./enrollment.service.js');

function course(price: number) {
  return {
    id: 'course-1',
    status: 'published',
    price: new Prisma.Decimal(price),
    currency: 'INR',
    deliveryMode: 'online',
    syllabus: [],
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  // Interactive transactions run their callback against the same mock client.
  db.$transaction.mockImplementation(async (fn: (tx: typeof db) => unknown) => fn(db));
  db.enrollment.findFirst.mockResolvedValue(null);
  db.enrollment.create.mockImplementation(async ({ data }) => ({ id: 'enr-1', ...data }));
  db.enrollment.update.mockImplementation(async ({ where, data }) => ({ id: where.id, ...data }));
  db.enrollment.updateMany.mockResolvedValue({ count: 1 });
  razorpay.createRazorpayOrder.mockResolvedValue({ id: 'order_1', amount: 49900, currency: 'INR' });
  razorpay.orderHasLivePayment.mockResolvedValue(false);
});

describe('createEnrollment — free courses (B4)', () => {
  it('activates directly without creating a Razorpay order', async () => {
    db.course.findFirst.mockResolvedValue(course(0));
    const result = await createEnrollment('student-1', 'course-1');

    expect(razorpay.createRazorpayOrder).not.toHaveBeenCalled();
    expect(result.order).toBeNull();
    expect(db.enrollment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ studentId: 'student-1', status: 'active', paymentAmount: 0 }),
    });
    expect(sessions.ensureSessionsForCourse).toHaveBeenCalled();
  });

  it('activates an abandoned checkout from when the course still had a price', async () => {
    db.course.findFirst.mockResolvedValue(course(0));
    db.enrollment.findFirst
      .mockResolvedValueOnce(null) // no active/completed enrollment
      .mockResolvedValueOnce({ id: 'enr-old', status: 'pending_payment' });
    await createEnrollment('student-1', 'course-1');

    expect(db.enrollment.create).not.toHaveBeenCalled();
    expect(db.enrollment.update).toHaveBeenCalledWith({
      where: { id: 'enr-old' },
      data: expect.objectContaining({ status: 'active', paymentAmount: 0 }),
    });
  });

  it('refuses a second enrollment in the same free course', async () => {
    db.course.findFirst.mockResolvedValue(course(0));
    db.enrollment.findFirst.mockResolvedValueOnce({ id: 'enr-1', status: 'active' });
    await expect(createEnrollment('student-1', 'course-1')).rejects.toMatchObject({ statusCode: 409 });
    expect(db.enrollment.create).not.toHaveBeenCalled();
  });
});

describe('createEnrollment — paid courses', () => {
  it('still creates a pending enrollment and a Razorpay order', async () => {
    db.course.findFirst.mockResolvedValue(course(499));
    const result = await createEnrollment('student-1', 'course-1');

    expect(db.enrollment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ status: 'pending_payment' }),
    });
    expect(razorpay.createRazorpayOrder).toHaveBeenCalledWith(49900, 'INR', 'enr-1');
    expect(result.order).toMatchObject({ id: 'order_1' });
  });

  it('stores the new order only if no other request stored one first', async () => {
    db.course.findFirst.mockResolvedValue(course(499));
    await createEnrollment('student-1', 'course-1');

    const write = db.enrollment.updateMany.mock.calls[0]?.[0];
    expect(write.where).toEqual({ id: 'enr-1', status: 'pending_payment', razorpayOrderId: null });
    expect(write.data.razorpayOrderId).toBe('order_1');
    expect(write.data.paymentAmount.toNumber()).toBe(499);
    // The old unconditional overwrite is gone.
    expect(db.enrollment.update).not.toHaveBeenCalled();
  });

  it('serializes check-and-create under a per-student/course advisory lock', async () => {
    db.course.findFirst.mockResolvedValue(course(499));
    await createEnrollment('student-1', 'course-1');

    expect(db.$transaction).toHaveBeenCalledTimes(1);
    const [sqlParts, namespace, lockKey] = db.$executeRaw.mock.calls[0] ?? [];
    // Transaction-scoped (released at commit/rollback), two-key form.
    expect(String(sqlParts)).toContain('pg_advisory_xact_lock(');
    expect(String(sqlParts)).not.toContain('pg_advisory_lock(');
    expect(namespace).toBe(0x454e524c);
    expect(lockKey).toBe('student-1:course-1');
    // The lock is taken before the duplicate check.
    expect(db.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
      db.enrollment.findFirst.mock.invocationCallOrder[0]!
    );
  });

  it('maps a lock or transaction timeout to a clear 503', async () => {
    db.course.findFirst.mockResolvedValue(course(499));
    db.$transaction.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Transaction timed out', { code: 'P2028', clientVersion: 'test' })
    );
    await expect(createEnrollment('student-1', 'course-1')).rejects.toMatchObject({ statusCode: 503 });
  });

  it('refuses a legacy course priced below the gateway minimum, without calling Razorpay', async () => {
    db.course.findFirst.mockResolvedValue(course(0.5));
    await expect(createEnrollment('student-1', 'course-1')).rejects.toMatchObject({ statusCode: 409 });
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(razorpay.createRazorpayOrder).not.toHaveBeenCalled();
  });

  it('does not enroll in an unpublished course', async () => {
    db.course.findFirst.mockResolvedValue(null);
    await expect(createEnrollment('student-1', 'course-1')).rejects.toMatchObject({ statusCode: 404 });
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});

describe('verifyEnrollmentPayment', () => {
  const input = { razorpayOrderId: 'order_1', razorpayPaymentId: 'pay_1', razorpaySignature: 'sig' };
  const pending = { id: 'enr-1', studentId: 'student-1', courseId: 'course-1', status: 'pending_payment', razorpayOrderId: 'order_1' };

  it('rejects a bad signature without activating', async () => {
    db.enrollment.findUnique.mockResolvedValue(pending);
    razorpay.verifyRazorpaySignature.mockReturnValue(false);
    await expect(verifyEnrollmentPayment('enr-1', 'student-1', input)).rejects.toMatchObject({ statusCode: 400 });
    expect(db.enrollment.updateMany).not.toHaveBeenCalled();
  });

  it('activates only while still pending, so a double verification fails cleanly', async () => {
    db.enrollment.findUnique.mockResolvedValue(pending);
    razorpay.verifyRazorpaySignature.mockReturnValue(true);
    db.enrollment.updateMany.mockResolvedValue({ count: 0 }); // the other request won
    await expect(verifyEnrollmentPayment('enr-1', 'student-1', input)).rejects.toMatchObject({ statusCode: 409 });
    expect(db.enrollment.updateMany).toHaveBeenCalledWith({
      where: { id: 'enr-1', status: 'pending_payment', razorpayOrderId: 'order_1' },
      data: { status: 'active', paymentRef: 'pay_1' },
    });
  });

  it("refuses another student's enrollment and a refunded one", async () => {
    db.enrollment.findUnique.mockResolvedValue(pending);
    await expect(verifyEnrollmentPayment('enr-1', 'student-2', input)).rejects.toMatchObject({ statusCode: 404 });
    db.enrollment.findUnique.mockResolvedValue({ ...pending, status: 'refunded' });
    await expect(verifyEnrollmentPayment('enr-1', 'student-1', input)).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('createEnrollment — reusing the Razorpay order (two tabs, retries)', () => {
  const pending = (overrides: Record<string, unknown> = {}) => ({
    id: 'enr-1',
    studentId: 'student-1',
    courseId: 'course-1',
    status: 'pending_payment',
    razorpayOrderId: 'order_A',
    paymentAmount: new Prisma.Decimal(499),
    ...overrides,
  });
  const orderA = (overrides: Record<string, unknown> = {}) => ({
    id: 'order_A',
    amount: 49900,
    currency: 'INR',
    receipt: 'enr-1',
    status: 'created',
    amount_paid: 0,
    ...overrides,
  });

  function withPending(row = pending()) {
    db.enrollment.findFirst
      .mockResolvedValueOnce(null) // no active/completed enrollment
      .mockResolvedValueOnce(row);
  }

  it('gives a second tab the same order instead of overwriting it', async () => {
    db.course.findFirst.mockResolvedValue(course(499));
    withPending();
    razorpay.fetchRazorpayOrder.mockResolvedValue(orderA());

    const result = await createEnrollment('student-1', 'course-1');

    expect(result.order).toEqual({ id: 'order_A', amount: 49900, currency: 'INR' });
    expect(razorpay.createRazorpayOrder).not.toHaveBeenCalled();
    expect(db.enrollment.updateMany).not.toHaveBeenCalled();
    expect(db.enrollment.update).not.toHaveBeenCalled();
  });

  it('reuses an order after an abandoned or failed attempt', async () => {
    db.course.findFirst.mockResolvedValue(course(499));
    withPending();
    razorpay.fetchRazorpayOrder.mockResolvedValue(orderA({ status: 'attempted' }));

    const result = await createEnrollment('student-1', 'course-1');
    expect(result.order?.id).toBe('order_A');
    expect(razorpay.createRazorpayOrder).not.toHaveBeenCalled();
  });

  it('two simultaneous first requests both return the one stored order', async () => {
    db.course.findFirst.mockResolvedValue(course(499));
    // This request created order_B, but order_A was stored first.
    razorpay.createRazorpayOrder.mockResolvedValue({ id: 'order_B', amount: 49900, currency: 'INR' });
    db.enrollment.updateMany.mockResolvedValueOnce({ count: 0 });
    db.enrollment.findUnique.mockResolvedValue(pending());
    razorpay.fetchRazorpayOrder.mockResolvedValue(orderA());

    const result = await createEnrollment('student-1', 'course-1');

    expect(result.order?.id).toBe('order_A');
    expect(result.enrollment.razorpayOrderId).toBe('order_A');
    expect(db.enrollment.updateMany).toHaveBeenCalledTimes(1);
  });

  it('replaces an order for an old price when nothing was paid on it', async () => {
    db.course.findFirst.mockResolvedValue(course(599));
    withPending();
    razorpay.fetchRazorpayOrder.mockResolvedValue(orderA()); // still 499
    razorpay.createRazorpayOrder.mockResolvedValue({ id: 'order_C', amount: 59900, currency: 'INR' });

    const result = await createEnrollment('student-1', 'course-1');

    expect(razorpay.orderHasLivePayment).toHaveBeenCalledWith('order_A');
    expect(razorpay.createRazorpayOrder).toHaveBeenCalledWith(59900, 'INR', 'enr-1');
    const write = db.enrollment.updateMany.mock.calls[0]?.[0];
    // Only replaces the order it inspected.
    expect(write.where).toEqual({ id: 'enr-1', status: 'pending_payment', razorpayOrderId: 'order_A' });
    expect(write.data.paymentAmount.toNumber()).toBe(599);
    expect(result.order?.id).toBe('order_C');
  });

  it('never replaces an old-price order that has a payment authorized or captured', async () => {
    db.course.findFirst.mockResolvedValue(course(599));
    withPending();
    razorpay.fetchRazorpayOrder.mockResolvedValue(orderA({ status: 'attempted' }));
    razorpay.orderHasLivePayment.mockResolvedValue(true);

    await expect(createEnrollment('student-1', 'course-1')).rejects.toMatchObject({
      statusCode: 409,
      details: { code: 'PAYMENT_ALREADY_RECEIVED' },
    });
    expect(razorpay.createRazorpayOrder).not.toHaveBeenCalled();
    expect(db.enrollment.updateMany).not.toHaveBeenCalled();
  });

  it('refuses to start a new checkout over an order that is already paid', async () => {
    db.course.findFirst.mockResolvedValue(course(499));
    withPending();
    razorpay.fetchRazorpayOrder.mockResolvedValue(orderA({ status: 'paid', amount_paid: 49900 }));

    await expect(createEnrollment('student-1', 'course-1')).rejects.toMatchObject({ statusCode: 409 });
    expect(razorpay.createRazorpayOrder).not.toHaveBeenCalled();
  });

  it('replaces an order Razorpay no longer knows, or one for another enrollment', async () => {
    db.course.findFirst.mockResolvedValue(course(499));
    withPending();
    razorpay.fetchRazorpayOrder.mockResolvedValueOnce(null);
    await createEnrollment('student-1', 'course-1');
    expect(razorpay.createRazorpayOrder).toHaveBeenCalledTimes(1);

    withPending();
    razorpay.fetchRazorpayOrder.mockResolvedValueOnce(orderA({ receipt: 'enr-other' }));
    await createEnrollment('student-1', 'course-1');
    expect(razorpay.createRazorpayOrder).toHaveBeenCalledTimes(2);
  });

  it("doesn't replace the order when the gateway can't be reached", async () => {
    db.course.findFirst.mockResolvedValue(course(499));
    withPending();
    razorpay.fetchRazorpayOrder.mockRejectedValue(Object.assign(new Error('down'), { statusCode: 502 }));

    await expect(createEnrollment('student-1', 'course-1')).rejects.toMatchObject({ statusCode: 502 });
    expect(razorpay.createRazorpayOrder).not.toHaveBeenCalled();
    expect(db.enrollment.updateMany).not.toHaveBeenCalled();
  });

  it('stops if the other tab finished paying meanwhile', async () => {
    db.course.findFirst.mockResolvedValue(course(499));
    db.enrollment.updateMany.mockResolvedValueOnce({ count: 0 });
    db.enrollment.findUnique.mockResolvedValue(pending({ status: 'active' }));

    await expect(createEnrollment('student-1', 'course-1')).rejects.toMatchObject({ statusCode: 409 });
  });

  it('never revives a refunded enrollment: a new purchase gets a new pending enrollment', async () => {
    db.course.findFirst.mockResolvedValue(course(499));
    // Only active/completed block; the refunded row is neither blocking nor pending.
    await createEnrollment('student-1', 'course-1');

    expect(db.enrollment.findFirst).toHaveBeenNthCalledWith(1, {
      where: { studentId: 'student-1', courseId: 'course-1', status: { in: ['active', 'completed'] } },
    });
    expect(db.enrollment.findFirst).toHaveBeenNthCalledWith(2, {
      where: { studentId: 'student-1', courseId: 'course-1', status: 'pending_payment' },
    });
    expect(db.enrollment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ status: 'pending_payment' }),
    });
    // The order write is conditional on the new row still being pending.
    expect(db.enrollment.updateMany.mock.calls[0]?.[0].where.status).toBe('pending_payment');
  });

  it('a free course keeps the old order id of an abandoned paid checkout', async () => {
    db.course.findFirst.mockResolvedValue(course(0));
    withPending();
    await createEnrollment('student-1', 'course-1');

    const data = db.enrollment.update.mock.calls[0]?.[0].data;
    expect(data).toEqual({ status: 'active', paymentAmount: 0 });
    expect(razorpay.fetchRazorpayOrder).not.toHaveBeenCalled();
  });
});

describe('verifyEnrollmentPayment — superseded orders', () => {
  const input = { razorpayOrderId: 'order_A', razorpayPaymentId: 'pay_1', razorpaySignature: 'sig' };

  it('refuses an order that is no longer the enrollment\'s, before checking the signature', async () => {
    db.enrollment.findUnique.mockResolvedValue({
      id: 'enr-1',
      studentId: 'student-1',
      courseId: 'course-1',
      status: 'pending_payment',
      razorpayOrderId: 'order_C',
    });
    await expect(verifyEnrollmentPayment('enr-1', 'student-1', input)).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(razorpay.verifyRazorpaySignature).not.toHaveBeenCalled();
    expect(db.enrollment.updateMany).not.toHaveBeenCalled();
  });

  it('activates a valid payment on the stored order', async () => {
    const row = {
      id: 'enr-1',
      studentId: 'student-1',
      courseId: 'course-1',
      status: 'pending_payment',
      razorpayOrderId: 'order_A',
    };
    db.enrollment.findUnique.mockResolvedValue(row);
    razorpay.verifyRazorpaySignature.mockReturnValue(true);
    db.enrollment.findUniqueOrThrow.mockResolvedValue({ ...row, status: 'active' });
    db.course.findUnique.mockResolvedValue(course(499));

    const result = await verifyEnrollmentPayment('enr-1', 'student-1', input);
    expect(razorpay.verifyRazorpaySignature).toHaveBeenCalledWith('order_A', 'pay_1', 'sig');
    expect(result.enrollment.status).toBe('active');
    expect(sessions.ensureSessionsForCourse).toHaveBeenCalled();
  });
});
