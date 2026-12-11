import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type {
  BulkEnrollmentApprovalDto,
  BulkEnrollmentConfirmDto,
  BulkEnrollmentPreviewDto,
  BulkEnrollmentPreviewRow,
} from '@forge-loom/shared-types';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import { ensureSessionsForCourse } from '../sessions/session.service.js';
import type { EnrollmentCsvRow } from './enrollmentCsv.js';

const REQUEST_INCLUDE = {
  student: { select: { id: true, email: true } },
  trainer: { select: { id: true, email: true } },
  course: { select: { id: true, title: true } },
  reviewer: { select: { id: true, email: true } },
};

type Tx = Prisma.TransactionClient;

interface RequestContext {
  collegeId: string;
  trainerId: string;
  courseId: string;
}

async function requireRequestContext(trainerId: string, courseId: string): Promise<RequestContext> {
  const [trainer, course] = await Promise.all([
    prisma.user.findUnique({
      where: { id: trainerId },
      select: { id: true, role: true, status: true, collegeId: true },
    }),
    prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true, trainerId: true, status: true },
    }),
  ]);

  if (!trainer || trainer.role !== 'trainer' || trainer.status !== 'active') {
    throw new ApiError(403, 'Invalid trainer account');
  }
  if (!trainer.collegeId) {
    throw new ApiError(403, 'Trainer is not associated with a college');
  }
  if (!course || course.status !== 'published') {
    throw new ApiError(404, 'Published course not found');
  }
  if (course.trainerId !== trainerId) {
    throw new ApiError(403, 'This course is not assigned to you');
  }

  return { collegeId: trainer.collegeId, trainerId, courseId };
}

async function requireStudentForRequest(studentId: string, context: RequestContext) {
  const student = await prisma.user.findUnique({
    where: { id: studentId },
    select: { id: true, role: true, status: true, collegeId: true },
  });

  if (!student || student.role !== 'student' || student.status !== 'active') {
    throw new ApiError(404, 'Active student not found');
  }
  if (student.collegeId !== context.collegeId) {
    throw new ApiError(403, 'Trainer and student must belong to the same college');
  }
  return student;
}

export async function createRequest(trainerId: string, courseId: string, studentId: string) {
  const context = await requireRequestContext(trainerId, courseId);
  await requireStudentForRequest(studentId, context);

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
    return prisma.trainerEnrollmentRequest.update({
      where: { id: existingRequest.id },
      data: {
        trainerId,
        collegeId: context.collegeId,
        status: 'pending',
        requestedAt: new Date(),
        decidedAt: null,
        reviewerId: null,
      },
      include: REQUEST_INCLUDE,
    });
  }

  return prisma.trainerEnrollmentRequest.create({
    data: {
      trainerId,
      studentId,
      courseId,
      collegeId: context.collegeId,
    },
    include: REQUEST_INCLUDE,
  });
}

export async function previewBulkEnrollmentRequests(
  trainerId: string,
  courseId: string,
  csvRows: EnrollmentCsvRow[]
): Promise<BulkEnrollmentPreviewDto> {
  const context = await requireRequestContext(trainerId, courseId);
  const validEmails = csvRows
    .filter((row) => row.validEmail && !row.duplicate)
    .map((row) => row.email);

  const users = await prisma.user.findMany({
    where: { email: { in: validEmails } },
    select: { id: true, email: true, role: true, status: true, collegeId: true },
  });
  const userByEmail = new Map(users.map((user) => [user.email.toLowerCase(), user]));
  const studentIds = users.filter((user) => user.role === 'student').map((user) => user.id);

  const [enrollments, requests] = await Promise.all([
    prisma.enrollment.findMany({
      where: {
        courseId,
        studentId: { in: studentIds },
        status: { in: ['active', 'completed'] },
      },
      select: { studentId: true },
    }),
    prisma.trainerEnrollmentRequest.findMany({
      where: {
        courseId,
        studentId: { in: studentIds },
      },
      select: { studentId: true, status: true },
    }),
  ]);

  const enrolledIds = new Set(enrollments.map((item) => item.studentId));
  const requestByStudentId = new Map(requests.map((item) => [item.studentId, item.status]));

  const rows: BulkEnrollmentPreviewRow[] = csvRows.map((row) => {
    if (!row.validEmail) {
      return {
        rowNumber: row.rowNumber,
        email: row.email,
        status: 'invalid_email',
        reason: 'Enter a valid email address',
      };
    }
    if (row.duplicate) {
      return {
        rowNumber: row.rowNumber,
        email: row.email,
        status: 'duplicate',
        reason: 'This email appears more than once',
      };
    }

    const user = userByEmail.get(row.email);
    if (!user) {
      return {
        rowNumber: row.rowNumber,
        email: row.email,
        status: 'unknown_student',
        reason: 'No account with this email was found',
      };
    }
    if (user.role !== 'student') {
      return {
        rowNumber: row.rowNumber,
        email: row.email,
        status: 'not_student',
        reason: 'This account is not a student',
      };
    }
    if (user.status !== 'active') {
      return {
        rowNumber: row.rowNumber,
        email: row.email,
        status: 'inactive_student',
        reason: 'This student account is inactive',
      };
    }
    if (user.collegeId !== context.collegeId) {
      return {
        rowNumber: row.rowNumber,
        email: row.email,
        status: 'wrong_college',
        reason: 'This student belongs to a different college',
      };
    }
    if (enrolledIds.has(user.id)) {
      return {
        rowNumber: row.rowNumber,
        email: row.email,
        status: 'already_enrolled',
        reason: 'This student is already enrolled in the course',
      };
    }

    const requestStatus = requestByStudentId.get(user.id);
    if (requestStatus && requestStatus !== 'rejected') {
      return {
        rowNumber: row.rowNumber,
        email: row.email,
        status: 'existing_request',
        reason: `A ${requestStatus} request already exists`,
      };
    }

    return {
      rowNumber: row.rowNumber,
      email: row.email,
      status: 'ready',
      studentId: user.id,
      requestState: requestStatus === 'rejected' ? 'rejected' : undefined,
    };
  });

  const ready = rows.filter((row) => row.status === 'ready').length;
  return {
    summary: { total: rows.length, ready, skipped: rows.length - ready },
    rows,
  };
}

export async function confirmBulkEnrollmentRequests(
  trainerId: string,
  courseId: string,
  studentIds: string[]
): Promise<BulkEnrollmentConfirmDto> {
  const context = await requireRequestContext(trainerId, courseId);
  const uniqueIds = [...new Set(studentIds)];
  const users = await prisma.user.findMany({
    where: { id: { in: uniqueIds } },
    select: { id: true, role: true, status: true, collegeId: true },
  });
  const userById = new Map(users.map((user) => [user.id, user]));

  const [enrollments, requests] = await Promise.all([
    prisma.enrollment.findMany({
      where: {
        courseId,
        studentId: { in: uniqueIds },
        status: { in: ['active', 'completed'] },
      },
      select: { studentId: true },
    }),
    prisma.trainerEnrollmentRequest.findMany({
      where: {
        courseId,
        studentId: { in: uniqueIds },
      },
      select: { id: true, studentId: true, status: true },
    }),
  ]);

  const enrolledIds = new Set(enrollments.map((item) => item.studentId));
  const requestByStudentId = new Map(requests.map((item) => [item.studentId, item]));
  const validIds: string[] = [];
  const initialResult = new Map<string, { status: 'skipped'; reason: string }>();

  for (const studentId of uniqueIds) {
    const user = userById.get(studentId);
    if (!user || user.role !== 'student' || user.status !== 'active') {
      initialResult.set(studentId, {
        status: 'skipped',
        reason: 'Active student account not found',
      });
    } else if (user.collegeId !== context.collegeId) {
      initialResult.set(studentId, {
        status: 'skipped',
        reason: 'Student belongs to a different college',
      });
    } else if (enrolledIds.has(studentId)) {
      initialResult.set(studentId, {
        status: 'skipped',
        reason: 'Student is already enrolled',
      });
    } else {
      const request = requestByStudentId.get(studentId);
      if (request && request.status !== 'rejected') {
        initialResult.set(studentId, {
          status: 'skipped',
          reason: `A ${request.status} request already exists`,
        });
      } else {
        validIds.push(studentId);
      }
    }
  }

  const reusedIds = new Set<string>();
  const createdIds = new Set<string>();

  if (validIds.length > 0) {
    const reusable = validIds.filter((id) => requestByStudentId.has(id));
    const missing = validIds.filter((id) => !requestByStudentId.has(id));
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      for (const studentId of reusable) {
        const request = requestByStudentId.get(studentId);
        if (!request) continue;
        const { count } = await tx.trainerEnrollmentRequest.updateMany({
          where: { id: request.id, status: 'rejected' },
          data: {
            trainerId,
            collegeId: context.collegeId,
            status: 'pending',
            requestedAt: now,
            decidedAt: null,
            reviewerId: null,
          },
        });
        if (count === 1) reusedIds.add(studentId);
      }

      const createData = missing.map((studentId) => {
        const id = randomUUID();
        return {
          id,
          trainerId,
          studentId,
          courseId,
          collegeId: context.collegeId,
        };
      });

      if (createData.length > 0) {
        await tx.trainerEnrollmentRequest.createMany({
          data: createData,
          skipDuplicates: true,
        });
        const created = await tx.trainerEnrollmentRequest.findMany({
          where: { id: { in: createData.map((item) => item.id) } },
          select: { id: true, studentId: true },
        });
        for (const item of created) {
          createdIds.add(item.studentId);
        }
      }
    });
  }

  const results = studentIds.map((studentId) => {
    if (initialResult.has(studentId)) {
      return {
        studentId,
        status: 'skipped' as const,
        reason: initialResult.get(studentId)?.reason,
      };
    }
    if (reusedIds.has(studentId)) {
      return { studentId, status: 'reused_rejected' as const };
    }
    if (createdIds.has(studentId)) {
      return { studentId, status: 'created' as const };
    }
    return {
      studentId,
      status: 'skipped' as const,
      reason: 'A request was created concurrently',
    };
  });

  const created = results.filter((item) => item.status === 'created').length;
  const reusedRejected = results.filter((item) => item.status === 'reused_rejected').length;
  const skipped = results.filter((item) => item.status === 'skipped').length;

  return {
    summary: {
      requested: studentIds.length,
      created,
      reusedRejected,
      skipped,
    },
    results,
  };
}

export async function listCollegeRequests(collegeId: string) {
  return prisma.trainerEnrollmentRequest.findMany({
    where: { collegeId },
    include: REQUEST_INCLUDE,
    orderBy: { requestedAt: 'desc' },
  });
}

async function activateEnrollment(tx: Tx, pendingRequest: { studentId: string; courseId: string }) {
  const existingEnrollment = await tx.enrollment.findFirst({
    where: {
      studentId: pendingRequest.studentId,
      courseId: pendingRequest.courseId,
    },
    orderBy: { createdAt: 'desc' },
  });

  if (existingEnrollment?.status === 'pending_payment') {
    await tx.enrollment.update({
      where: { id: existingEnrollment.id },
      data: {
        status: 'active',
        paymentAmount: 0,
        razorpayOrderId: null,
        paymentRef: null,
      },
    });
  } else if (!existingEnrollment || !['active', 'completed'].includes(existingEnrollment.status)) {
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

async function approvePendingRequest(
  tx: Tx,
  collegeId: string,
  reviewerId: string,
  requestId: string
) {
  const pendingRequest = await tx.trainerEnrollmentRequest.findFirst({
    where: { id: requestId, collegeId, status: 'pending' },
  });
  if (!pendingRequest) return null;

  const { count } = await tx.trainerEnrollmentRequest.updateMany({
    where: { id: requestId, collegeId, status: 'pending' },
    data: {
      status: 'approved',
      reviewerId,
      decidedAt: new Date(),
    },
  });
  if (count !== 1) return null;

  await activateEnrollment(tx, pendingRequest);
  return tx.trainerEnrollmentRequest.findUniqueOrThrow({
    where: { id: requestId },
    include: REQUEST_INCLUDE,
  });
}

export async function decideRequest(
  collegeId: string,
  reviewerId: string,
  requestId: string,
  decision: 'approved' | 'rejected'
) {
  const request = await prisma.$transaction(async (tx) => {
    if (decision === 'approved') {
      const approved = await approvePendingRequest(tx, collegeId, reviewerId, requestId);
      if (!approved) {
        throw new ApiError(404, 'Pending enrollment request not found');
      }
      return approved;
    }

    const pendingRequest = await tx.trainerEnrollmentRequest.findFirst({
      where: { id: requestId, collegeId, status: 'pending' },
    });
    if (!pendingRequest) {
      throw new ApiError(404, 'Pending enrollment request not found');
    }

    return tx.trainerEnrollmentRequest.update({
      where: { id: requestId },
      data: {
        status: 'rejected',
        reviewerId,
        decidedAt: new Date(),
      },
      include: REQUEST_INCLUDE,
    });
  });

  if (decision === 'approved') {
    await ensureSessionsForApprovedCourse(request.courseId);
  }
  return request;
}

async function ensureSessionsForApprovedCourse(courseId: string) {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: { syllabus: { orderBy: { dayNumber: 'asc' } } },
  });
  if (!course) {
    throw new ApiError(404, 'Course not found');
  }
  await ensureSessionsForCourse(course);
}

export async function bulkApproveRequests(
  collegeId: string,
  reviewerId: string,
  requestIds: string[]
): Promise<BulkEnrollmentApprovalDto> {
  const transactionResults = await prisma.$transaction(
    async (tx) => {
      const results: BulkEnrollmentApprovalDto['results'] = [];
      const approvedCourseIds: string[] = [];

      for (const requestId of requestIds) {
        const approved = await approvePendingRequest(tx, collegeId, reviewerId, requestId);
        if (!approved) {
          results.push({
            requestId,
            status: 'skipped',
            reason: 'Request is no longer pending or belongs to another college',
          });
        } else {
          results.push({ requestId, status: 'approved' });
          approvedCourseIds.push(approved.courseId);
        }
      }

      return { results, approvedCourseIds };
    },
    { timeout: 30_000 }
  );

  const courseIds = [...new Set(transactionResults.approvedCourseIds)];
  if (courseIds.length > 0) {
    const courses = await prisma.course.findMany({
      where: { id: { in: courseIds } },
      include: { syllabus: { orderBy: { dayNumber: 'asc' } } },
    });
    for (const course of courses) {
      await ensureSessionsForCourse(course);
    }
  }

  const approved = transactionResults.results.filter((item) => item.status === 'approved').length;
  return {
    summary: {
      requested: requestIds.length,
      approved,
      skipped: requestIds.length - approved,
    },
    results: transactionResults.results,
  };
}

export async function listEligibleStudents(trainerId: string, courseId: string) {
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

  if (!trainer || trainer.role !== 'trainer' || trainer.status !== 'active' || !trainer.collegeId) {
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
