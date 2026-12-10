
import type { Enrollment } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import {
  createRazorpayOrder,
  verifyRazorpaySignature,
  type RazorpayOrder,
} from './razorpay.client.js';
import { ensureSessionsForCourse } from '../sessions/session.service.js';
import type { CourseWithSyllabus } from '../courses/courseAccess.js';
import type { VerifyPaymentInput } from './enrollment.validation.js';

export interface EnrollmentWithCourse {
  enrollment: Enrollment;
  course: CourseWithSyllabus;
}

export interface EnrollmentWithOrder extends EnrollmentWithCourse {
  order: RazorpayOrder;
}

const SYLLABUS_INCLUDE = {
  syllabus: { orderBy: { dayNumber: 'asc' as const } },
};

// Active and completed enrollments cannot be purchased again.
// Pending payment enrollments can be reused for retrying checkout.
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
    });
  }

  // Existing Razorpay order creation is preserved.
  const order = await createRazorpayOrder(
    Math.round(course.price.toNumber() * 100),
    course.currency,
    enrollment.id
  );

  enrollment = await prisma.enrollment.update({
    where: { id: enrollment.id },
    data: { razorpayOrderId: order.id },
  });

  return { enrollment, course, order };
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

  // Activate enrollment and mark the approved trainer request as paid
  // together, so the two database changes stay consistent.
  const updated = await prisma.$transaction(async (tx) => {
    const activeEnrollment = await tx.enrollment.update({
      where: { id: enrollmentId },
      data: {
        status: 'active',
        paymentRef: input.razorpayPaymentId,
      },
    });

    await tx.trainerEnrollmentRequest.updateMany({
      where: {
        studentId,
        courseId: activeEnrollment.courseId,
        status: 'approved',
      },
      data: {
        status: 'paid',
      },
    });

    return activeEnrollment;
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
