<<<<<<< HEAD
import { Prisma, type Enrollment } from '@prisma/client';
import { coursePriceProblem } from '@forge-loom/shared-types';
=======

import type { Enrollment } from '@prisma/client';
>>>>>>> origin/anurag_work
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import {
  createRazorpayOrder,
  fetchRazorpayOrder,
  orderHasLivePayment,
  verifyRazorpaySignature,
  type RazorpayOrder,
  type RazorpayOrderState,
} from './razorpay.client.js';
import { ensureSessionsForCourse } from '../sessions/session.service.js';
import type { CourseWithSyllabus } from '../courses/courseAccess.js';
import type { VerifyPaymentInput } from './enrollment.validation.js';

export interface EnrollmentWithCourse {
  enrollment: Enrollment;
  course: CourseWithSyllabus;
}

export interface EnrollmentWithOrder extends EnrollmentWithCourse {
  /** null for a free course: the enrollment is already active, no checkout. */
  order: RazorpayOrder | null;
}

const SYLLABUS_INCLUDE = {
  syllabus: { orderBy: { dayNumber: 'asc' as const } },
};

<<<<<<< HEAD
// A student can start a fresh purchase only once a prior enrollment in the
// same course was refunded — an active/completed enrollment blocks a second
// purchase outright (disclosed decision, roadmap left this to us). A
// `pending_payment` enrollment isn't blocking — it's reused so an abandoned
// checkout can be retried, together with its Razorpay order while that order
// still fits (see attachOrder).
=======
// Active and completed enrollments cannot be purchased again.
// Pending payment enrollments can be reused for retrying checkout.
>>>>>>> origin/anurag_work
const BLOCKED_REENROLL_STATUSES = ['active', 'completed'] as const;

export async function createEnrollment(
  studentId: string,
  courseId: string
): Promise<EnrollmentWithOrder> {
  const course = await prisma.course.findFirst({
    where: { id: courseId, status: 'published' },
    include: SYLLABUS_INCLUDE,
  });

  if (!course) {
    throw new ApiError(404, 'Course not found');
  }

  // Trainer-assigned courses require College Admin approval.
  // Courses without an assigned trainer retain the existing enrollment flow.
  if (course.trainerId) {
    const request = await prisma.trainerEnrollmentRequest.findUnique({
      where: {
        studentId_courseId: {
          studentId,
          courseId,
        },
      },
<<<<<<< HEAD
=======
    });

    if (!request || !['approved', 'paid'].includes(request.status)) {
      throw new ApiError(
        403,
        'College Admin approval is required before enrolling in this course'
      );
    }
  }

  const blocked = await prisma.enrollment.findFirst({
    where: {
      studentId,
      courseId,
      status: { in: [...BLOCKED_REENROLL_STATUSES] },
    },
  });

  if (blocked) {
    throw new ApiError(409, 'You are already enrolled in this course');
  }

  let enrollment = await prisma.enrollment.findFirst({
    where: {
      studentId,
      courseId,
      status: 'pending_payment',
    },
  });

  if (!enrollment) {
    enrollment = await prisma.enrollment.create({
      data: {
        studentId,
        courseId,
        status: 'pending_payment',
        paymentAmount: course.price,
      },
>>>>>>> origin/anurag_work
    });

    if (!request || !['approved', 'paid'].includes(request.status)) {
      throw new ApiError(
        403,
        'College Admin approval is required before enrolling in this course'
      );
    }
  }

  const isFree = course.price.isZero();
  // A course saved before the gateway rules were enforced (price below the
  // minimum, or a currency payments aren't set up for): fail with a clear
  // message instead of a 502 from Razorpay.
  if (coursePriceProblem(course.price.toNumber(), course.currency)) {
    throw new ApiError(
      409,
      "This course can't be purchased right now because its price or currency isn't supported by the payment gateway. Please contact the course admin."
    );
  }

  // Check-then-write runs under a per-(student, course) transaction-scoped
  // advisory lock: two simultaneous requests (double click, two tabs) would
  // otherwise both pass the checks and create two enrollments — there's no
  // unique constraint to stop them, since a refunded student may legitimately
  // enroll again.
  let enrollment = await runLocked(studentId, courseId, async (tx) => {
    const blocked = await tx.enrollment.findFirst({
      where: { studentId, courseId, status: { in: [...BLOCKED_REENROLL_STATUSES] } },
    });
    if (blocked) {
      throw new ApiError(409, 'You are already enrolled in this course');
    }

    const pending = await tx.enrollment.findFirst({
      where: { studentId, courseId, status: 'pending_payment' },
    });

    if (isFree) {
      const data = { status: 'active' as const, paymentAmount: 0 };
      return pending
        ? tx.enrollment.update({ where: { id: pending.id }, data })
        : tx.enrollment.create({ data: { studentId, courseId, ...data } });
    }

    return (
      pending ??
      tx.enrollment.create({
        data: { studentId, courseId, status: 'pending_payment', paymentAmount: course.price },
      })
    );
  });

  if (isFree) {
    // Same follow-up as a verified payment (offline session calendar).
    await ensureSessionsForCourse(course);
    return { enrollment, course, order: null };
  }

  // Outside the transaction: never hold a DB transaction open across a
  // third-party HTTP call.
  const attached = await attachOrder(enrollment, {
    amount: Math.round(course.price.toNumber() * 100),
    currency: course.currency.trim().toUpperCase(),
    price: course.price,
  });
  enrollment = attached.enrollment;

  return { enrollment, course, order: attached.order };
}

export const PAYMENT_ALREADY_RECEIVED = 'PAYMENT_ALREADY_RECEIVED';

function paymentAlreadyReceived(): ApiError {
  return new ApiError(
    409,
    "A payment for this course has already been received and is still being confirmed. Please don't pay again — reload in a few minutes, or contact support if your course doesn't unlock.",
    { code: PAYMENT_ALREADY_RECEIVED }
  );
}

interface ExpectedOrder {
  /** Smallest currency unit (paise). */
  amount: number;
  currency: string;
  price: Prisma.Decimal;
}

/** A pending enrollment's order can be paid again only if it still charges exactly this. */
function orderFits(order: RazorpayOrderState, expected: ExpectedOrder, enrollmentId: string) {
  return (
    order.amount === expected.amount &&
    order.currency.toUpperCase() === expected.currency &&
    order.receipt === enrollmentId
  );
}

/** Rounds of "lost the race, re-read, try again" before giving up. */
const MAX_ORDER_ATTEMPTS = 3;

/**
 * Gives a pending enrollment exactly one current Razorpay order and returns it.
 *
 *  - A stored order that still fits (same amount, currency and enrollment)
 *    is reused, so two tabs — or a retry after closing the checkout — pay the
 *    SAME order. Razorpay accepts one successful payment per order.
 *  - A stored order that was already paid, or (when it no longer fits, e.g.
 *    after a price change) has a payment authorized or captured on it, is
 *    never replaced: the student gets a 409 instead of a second charge.
 *  - Otherwise a new order is created and stored with a conditional update
 *    that only succeeds if the stored order is still the one we looked at
 *    (and the enrollment is still pending). The loser of a race re-reads and
 *    returns the winner's order; its own order was never shown to anyone, so
 *    nothing can be paid on it.
 *
 * Order and amount are written together here and nowhere else, so the stored
 * amount always matches the stored order.
 */
async function attachOrder(
  enrollment: Enrollment,
  expected: ExpectedOrder
): Promise<{ enrollment: Enrollment; order: RazorpayOrder }> {
  let current = enrollment;
  for (let attempt = 0; attempt < MAX_ORDER_ATTEMPTS; attempt++) {
    // Never undefined: in a Prisma `where`, undefined means "don't filter",
    // which would make the conditional update below unconditional.
    const storedId = current.razorpayOrderId ?? null;
    if (storedId) {
      const stored = await fetchRazorpayOrder(storedId);
      if (stored) {
        if (stored.status === 'paid' || stored.amount_paid > 0) throw paymentAlreadyReceived();
        if (orderFits(stored, expected, current.id)) {
          return {
            enrollment: current,
            order: { id: stored.id, amount: stored.amount, currency: stored.currency },
          };
        }
        if (await orderHasLivePayment(storedId)) throw paymentAlreadyReceived();
      }
      // Unknown to Razorpay, or superseded with nothing paid on it: replace it.
    }

    const order = await createRazorpayOrder(expected.amount, expected.currency, current.id);
    const { count } = await prisma.enrollment.updateMany({
      where: { id: current.id, status: 'pending_payment', razorpayOrderId: storedId },
      data: { razorpayOrderId: order.id, paymentAmount: expected.price },
    });
    if (count === 1) {
      return {
        enrollment: { ...current, razorpayOrderId: order.id, paymentAmount: expected.price },
        order,
      };
    }

    // Another request stored its order first, or the enrollment changed.
    const latest = await prisma.enrollment.findUnique({ where: { id: current.id } });
    if (!latest) throw new ApiError(404, 'Enrollment not found');
    if (latest.status === 'active' || latest.status === 'completed') {
      throw new ApiError(409, 'You are already enrolled in this course');
    }
    if (latest.status !== 'pending_payment') {
      throw new ApiError(409, 'This enrollment changed while checkout was starting. Please reload and try again.');
    }
    current = latest;
  }
  throw new ApiError(409, "Checkout couldn't be started. Please try again.");
}

/** Arbitrary constant ("ENRL") — the advisory-lock namespace for enrollment creation. */
const ENROLLMENT_LOCK_NAMESPACE = 0x454e524c;

type Tx = Prisma.TransactionClient;

async function runLocked<T>(
  studentId: string,
  courseId: string,
  work: (tx: Tx) => Promise<T>
): Promise<T> {
  try {
    return await prisma.$transaction(
      async (tx) => {
        // cuids contain no ':', so the joined key is unambiguous.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ENROLLMENT_LOCK_NAMESPACE}::int4, hashtext(${`${studentId}:${courseId}`}::text))`;
        return work(tx);
      },
      // maxWait: time to get a pooled connection; timeout: whole transaction,
      // lock wait included. Contention is only ever the same student
      // double-submitting, so these are generous.
      { maxWait: 5_000, timeout: 10_000 }
    );
  } catch (err) {
    // P2024: no pooled connection in time; P2028: transaction timed out.
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      (err.code === 'P2024' || err.code === 'P2028')
    ) {
      throw new ApiError(503, 'The server is busy. Please try enrolling again in a moment.');
    }
    throw err;
  }
}

export async function verifyEnrollmentPayment(
  enrollmentId: string,
  studentId: string,
  input: VerifyPaymentInput
): Promise<EnrollmentWithCourse> {
  const enrollment = await prisma.enrollment.findUnique({
    where: { id: enrollmentId },
  });

  if (!enrollment || enrollment.studentId !== studentId) {
    throw new ApiError(404, 'Enrollment not found');
  }

  if (enrollment.status !== 'pending_payment') {
    throw new ApiError(400, 'This enrollment is not awaiting payment');
  }

  if (enrollment.razorpayOrderId !== input.razorpayOrderId) {
    throw new ApiError(400, 'Order does not match this enrollment');
  }

  // Verify Razorpay payment signature before changing enrollment status.
  const valid = verifyRazorpaySignature(
    input.razorpayOrderId,
    input.razorpayPaymentId,
    input.razorpaySignature
  );

  if (!valid) {
    throw new ApiError(400, 'Payment verification failed');
  }

  // Conditional on still being pending, so two concurrent verifications of
  // the same payment can't both succeed (or revive a refunded enrollment).
  const { count } = await prisma.enrollment.updateMany({
    where: { id: enrollmentId, status: 'pending_payment', razorpayOrderId: input.razorpayOrderId },
    data: { status: 'active', paymentRef: input.razorpayPaymentId },
  });
  if (count === 0) {
    throw new ApiError(409, 'This payment has already been processed');
  }
  const updated = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } });

  await prisma.trainerEnrollmentRequest.updateMany({
    where: {
      studentId,
      courseId: updated.courseId,
      status: 'approved',
    },
    data: {
      status: 'paid',
    },
  });

  const course = await prisma.course.findUnique({
    where: { id: updated.courseId },
    include: SYLLABUS_INCLUDE,
  });

  if (!course) {
    throw new ApiError(404, 'Course not found');
  }

  // Preserve existing offline course session generation.
  await ensureSessionsForCourse(course);

  return { enrollment: updated, course };
}

export async function listMyEnrollments(
  studentId: string
): Promise<EnrollmentWithCourse[]> {
  const enrollments = await prisma.enrollment.findMany({
    where: { studentId },
    orderBy: { createdAt: 'desc' },
  });

  const courses = await prisma.course.findMany({
    where: {
      id: { in: enrollments.map((e) => e.courseId) },
    },
    include: SYLLABUS_INCLUDE,
  });

  const courseById = new Map(
    courses.map((course) => [course.id, course])
  );

  const rows: EnrollmentWithCourse[] = [];

  for (const enrollment of enrollments) {
    const course = courseById.get(enrollment.courseId);

    if (course) {
      rows.push({ enrollment, course });
    }
  }

  return rows;
}
