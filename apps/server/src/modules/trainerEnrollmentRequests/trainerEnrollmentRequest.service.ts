
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import { ensureSessionsForCourse } from '../sessions/session.service.js';
import { createNotification } from '../notifications/notification.service.js';

const REQUEST_INCLUDE = {
  student: { select: { id: true, email: true, studentProfile: { select: { name: true } } } },
  trainer: { select: { id: true, email: true } },
  course: { select: { id: true, title: true } },
  reviewer: { select: { id: true, email: true } },
};

export async function createRequest(
  trainerId: string,
  courseId: string,
  studentId: string
) {
  const [trainer, student, course] = await Promise.all([
    prisma.user.findUnique({
      where: { id: trainerId },
      select: { id: true, role: true, status: true, collegeId: true },
    }),
    prisma.user.findUnique({
      where: { id: studentId },
      select: { id: true, role: true, status: true, collegeId: true },
    }),
    prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true, title: true, trainerId: true, status: true },
    }),
  ]);

  if (!trainer || trainer.role !== 'trainer' || trainer.status !== 'active') {
    throw new ApiError(403, 'Invalid trainer account');
  }

  if (!student || student.role !== 'student' || student.status !== 'active') {
    throw new ApiError(404, 'Active student not found');
  }

  if (!course || course.status !== 'published') {
    throw new ApiError(404, 'Published course not found');
  }

  if (course.trainerId !== trainerId) {
    throw new ApiError(403, 'This course is not assigned to you');
  }

  if (!trainer.collegeId || trainer.collegeId !== student.collegeId) {
    throw new ApiError(403, 'Trainer and student must belong to the same college');
  }

  const existingEnrollment = await prisma.enrollment.findFirst({
    where: {
      studentId,
      courseId,
      status: { in: ['active', 'completed'] },
    },
  });

  if (existingEnrollment) {
    throw new ApiError(409, 'Student is already enrolled in this course');
  }

  const existingRequest = await prisma.trainerEnrollmentRequest.findUnique({
    where: {
      studentId_courseId: { studentId, courseId },
    },
  });

  if (existingRequest && existingRequest.status !== 'rejected') {
    throw new ApiError(409, 'An enrollment request already exists for this student');
  }

  if (existingRequest) {
    const reopened = await prisma.trainerEnrollmentRequest.update({
      where: { id: existingRequest.id },
      data: {
        trainerId,
        collegeId: trainer.collegeId,
        status: 'pending',
        requestedAt: new Date(),
        decidedAt: null,
        reviewerId: null,
      },
      include: REQUEST_INCLUDE,
    });
    await notifyCollegeAdmins(reopened.collegeId, course.title);
    return reopened;
  }

  const created = await prisma.trainerEnrollmentRequest.create({
    data: {
      trainerId,
      studentId,
      courseId,
      collegeId: trainer.collegeId,
    },
    include: REQUEST_INCLUDE,
  });
  await notifyCollegeAdmins(created.collegeId, course.title);
  return created;
}

/** Best effort: tells the college's admins a request is waiting. */
async function notifyCollegeAdmins(collegeId: string, courseTitle: string): Promise<void> {
  const admins = await prisma.user.findMany({
    where: { collegeId, role: 'college_admin', status: 'active' },
    select: { id: true },
  });
  await Promise.all(
    admins.map((a) =>
      createNotification(
        a.id,
        'enrollment_request',
        'New enrollment request',
        `A trainer asked to enroll a student in ${courseTitle}.`
      ).catch(() => undefined)
    )
  );
}

export async function listCollegeRequests(
  collegeId: string,
  status?: 'pending' | 'approved' | 'rejected' | 'paid'
) {
  return prisma.trainerEnrollmentRequest.findMany({
    where: { collegeId, ...(status && { status }) },
    include: REQUEST_INCLUDE,
    orderBy: { requestedAt: 'desc' },
  });
}

export async function decideRequest(
  collegeId: string,
  reviewerId: string,
  requestId: string,
  decision: 'approved' | 'rejected'
) {
  const request = await prisma.$transaction(async (tx) => {
    const pendingRequest = await tx.trainerEnrollmentRequest.findFirst({
      where: {
        id: requestId,
        collegeId,
        status: 'pending',
      },
    });

    if (!pendingRequest) {
      const decided = await tx.trainerEnrollmentRequest.findFirst({ where: { id: requestId, collegeId } });
      throw decided
        ? new ApiError(409, `This request was already ${decided.status}.`)
        : new ApiError(404, 'Enrollment request not found');
    }

    // Claim the request first: of two concurrent decisions only one can move
    // it out of "pending", so an approval can never create two enrollments.
    const claimed = await tx.trainerEnrollmentRequest.updateMany({
      where: { id: requestId, collegeId, status: 'pending' },
      data: { status: decision, reviewerId, decidedAt: new Date() },
    });
    if (claimed.count === 0) {
      throw new ApiError(409, 'This request was just decided by someone else.');
    }

    if (decision === 'approved') {
      const existingEnrollment = await tx.enrollment.findFirst({
        where: {
          studentId: pendingRequest.studentId,
          courseId: pendingRequest.courseId,
        },
        orderBy: {
          createdAt: 'desc',
        },
      });

      if (existingEnrollment?.status === 'pending_payment') {
        // Convert an existing unpaid enrollment into a FREE active enrollment.
        await tx.enrollment.update({
          where: { id: existingEnrollment.id },
          data: {
            status: 'active',
            paymentAmount: 0,
            razorpayOrderId: null,
            paymentRef: null,
          },
        });
      } else if (
        !existingEnrollment ||
        !['active', 'completed'].includes(existingEnrollment.status)
      ) {
        // Create a FREE active enrollment.
        await tx.enrollment.create({
          data: {
            studentId: pendingRequest.studentId,
            courseId: pendingRequest.courseId,
            status: 'active',
            paymentAmount: 0,
          },
        });
      }
    }

    return tx.trainerEnrollmentRequest.findUniqueOrThrow({
      where: { id: requestId },
      include: REQUEST_INCLUDE,
    });
  });

  // The decision is committed above. Follow-up work is best effort: a failure
  // here must not report the (already saved) decision as failed.
  if (decision === 'approved') {
    try {
      const course = await prisma.course.findUnique({
        where: { id: request.courseId },
        include: { syllabus: { orderBy: { dayNumber: 'asc' } } },
      });
      if (course) await ensureSessionsForCourse(course);
    } catch (err) {
      console.error('Session generation after enrollment approval failed:', err);
    }
  }

  const verb = decision === 'approved' ? 'approved' : 'rejected';
  await Promise.all(
    [request.studentId, request.trainerId].map((userId) =>
      createNotification(
        userId,
        'enrollment_decided',
        `Enrollment ${verb}: ${request.course.title}`,
        userId === request.studentId
          ? decision === 'approved'
            ? 'You can now open the course from My Courses.'
            : 'Your college did not approve this enrollment.'
          : `${request.student.studentProfile?.name ?? request.student.email} — ${verb} by the college admin.`
      ).catch(() => undefined)
    )
  );

  return request;
}

export async function listEligibleStudents(
  trainerId: string,
  courseId: string
) {
  const [trainer, course] = await Promise.all([
    prisma.user.findUnique({
      where: { id: trainerId },
      select: {
        id: true,
        role: true,
        status: true,
        collegeId: true,
      },
    }),
    prisma.course.findUnique({
      where: { id: courseId },
      select: {
        id: true,
        trainerId: true,
        status: true,
      },
    }),
  ]);

  if (!trainer || trainer.role !== 'trainer' || trainer.status !== 'active') {
    throw new ApiError(403, 'Invalid trainer account');
  }

  if (!course || course.trainerId !== trainerId) {
    throw new ApiError(403, 'This course is not assigned to you');
  }

  if (!trainer.collegeId) {
    throw new ApiError(403, 'Trainer is not associated with a college');
  }

  const profiles = await prisma.studentProfile.findMany({
    where: {
      collegeId: trainer.collegeId,
      user: {
        is: {
          role: 'student',
          status: 'active',
        },
      },
    },
    include: {
      user: {
        select: {
          id: true,
          email: true,
        },
      },
    },
    orderBy: {
      name: 'asc',
    },
  });

  const [enrollments, requests] = await Promise.all([
    prisma.enrollment.findMany({
      where: {
        courseId,
        status: { in: ['active', 'completed'] },
      },
      select: { studentId: true },
    }),
    prisma.trainerEnrollmentRequest.findMany({
      where: {
        courseId,
        status: { in: ['pending', 'approved', 'paid'] },
      },
      select: { studentId: true },
    }),
  ]);

  const excludedIds = new Set([
    ...enrollments.map((item) => item.studentId),
    ...requests.map((item) => item.studentId),
  ]);

  return profiles
    .filter((profile) => !excludedIds.has(profile.userId))
    .map((profile) => ({
      id: profile.userId,
      name: profile.name,
      email: profile.user.email,
    }));
}

export async function listCollegeStudents(trainerId: string) {
  const trainer = await prisma.user.findUnique({
    where: { id: trainerId },
    select: {
      id: true,
      role: true,
      status: true,
      collegeId: true,
    },
  });

  if (
    !trainer ||
    trainer.role !== 'trainer' ||
    trainer.status !== 'active' ||
    !trainer.collegeId
  ) {
    throw new ApiError(403, 'Valid college trainer account required');
  }

  return prisma.user.findMany({
    where: {
      role: 'student',
      status: 'active',
      collegeId: trainer.collegeId,
    },
    select: {
      id: true,
      email: true,
    },
    orderBy: {
      email: 'asc',
    },
  });
}
