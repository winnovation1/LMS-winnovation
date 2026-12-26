import { createHash, randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { Role, type CohortMembershipResultDto } from '@forge-loom/shared-types';
import { prisma } from '../../config/prisma.js';
import { env } from '../../config/env.js';
import type { AuthenticatedUser } from '../../middleware/authenticate.js';
import { ApiError } from '../../utils/ApiError.js';
import { hashPassword } from '../../utils/password.js';
import { toPrismaEnum } from '../../utils/prismaEnum.js';
import { requireCourse } from '../courses/courseAccess.js';
import { ensureSessionsForCourse } from '../sessions/session.service.js';
import { addMembers, importMembers } from '../cohorts/cohort.service.js';
import type { CourseAdminEnrollmentInput } from './courseAdminEnrollment.validation.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function requireOwnedCourse(courseId: string, viewer: AuthenticatedUser) {
  if (viewer.role !== Role.CourseAdmin) throw new ApiError(403, 'Only the owning Course Admin can enroll students');
  const profile = await prisma.courseAdminProfile.findUnique({ where: { userId: viewer.userId }, select: { id: true } });
  if (!profile) throw new ApiError(403, 'Course Admin profile not found');
  const course = await prisma.course.findFirst({ where: { id: courseId, createdBy: profile.id } });
  if (!course) throw new ApiError(404, 'Course not found');
  if (course.status === 'archived') throw new ApiError(400, 'Archived courses cannot accept new enrollments');
  return course;
}

async function serializable<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await prisma.$transaction(work, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (attempt < 2 && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') continue;
      throw error;
    }
  }
}

export async function enrollCourseAdminStudents(
  input: CourseAdminEnrollmentInput,
  viewer: AuthenticatedUser
): Promise<CohortMembershipResultDto> {
  const course = await requireOwnedCourse(input.courseId, viewer);

  if (input.batchId) {
    const batch = await prisma.cohort.findFirst({ where: { id: input.batchId, courseId: course.id }, select: { id: true, collegeId: true } });
    if (!batch) throw new ApiError(400, 'Selected batch does not belong to this course');
    if (input.collegeId && input.collegeId !== batch.collegeId) throw new ApiError(400, 'Selected college does not match the batch');
    if (input.studentIds?.length) return addMembers(batch.id, { studentIds: input.studentIds }, viewer);
    return importMembers(batch.id, { rows: input.rows ?? [], createMissing: input.createMissing }, viewer);
  }

  if (!input.collegeId) throw new ApiError(400, 'Select a college for course-level enrollment');
  const college = await prisma.college.findUnique({ where: { id: input.collegeId }, select: { id: true } });
  if (!college) throw new ApiError(400, 'College not found');

  const invalid: CohortMembershipResultDto['invalid'] = [];
  const notFound: string[] = [];
  const rows = new Map<string, { name: string; email: string; row: number }>();
  for (const [index, row] of (input.rows ?? []).entries()) {
    const email = row.email.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      invalid.push({ row: index + 2, value: row.email, reason: 'Not a valid email address' });
      continue;
    }
    if (rows.has(email)) {
      invalid.push({ row: index + 2, value: email, reason: 'Duplicate email in file' });
      continue;
    }
    rows.set(email, { name: row.name?.trim() ?? '', email, row: index + 2 });
  }

  const result = await serializable(async (tx) => {
    const requestedIds = [...new Set(input.studentIds ?? [])];
    const emailList = [...rows.keys()];
    const matchedUsers = emailList.length
      ? await tx.user.findMany({ where: { email: { in: emailList, mode: 'insensitive' } }, select: { id: true, email: true, role: true, status: true, collegeId: true } })
      : [];
    const usersByEmail = new Map(matchedUsers.map((user) => [user.email.toLowerCase(), user]));
    const studentIds = [...requestedIds];
    const created: CohortMembershipResultDto['created'] = [];

    for (const row of rows.values()) {
      const existing = usersByEmail.get(row.email);
      if (existing) {
        if (existing.role !== 'student') invalid.push({ row: row.row, value: row.email, reason: `Account is a ${existing.role}, not a student` });
        else if (existing.status === 'suspended') invalid.push({ row: row.row, value: row.email, reason: 'Student account is suspended' });
        else if (existing.collegeId !== input.collegeId) invalid.push({ row: row.row, value: row.email, reason: 'Student is not associated with the selected college' });
        else studentIds.push(existing.id);
        continue;
      }
      if (!input.createMissing) {
        notFound.push(row.email);
        continue;
      }
      if (!row.name) {
        invalid.push({ row: row.row, value: row.email, reason: 'Name is required to create a new student' });
        continue;
      }
      const newUser = await tx.user.create({
        data: {
          email: row.email,
          passwordHash: await hashPassword(randomBytes(24).toString('base64url')),
          role: toPrismaEnum(Role.Student),
          collegeId: input.collegeId,
          studentProfile: { create: { name: row.name, collegeId: input.collegeId } },
        },
      });
      const token = randomBytes(32).toString('base64url');
      await tx.studentInvitation.create({
        data: { userId: newUser.id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
      });
      const invite = new URL('/student/setup', env.clientOrigin.split(',')[0]?.trim() || 'http://localhost:5173');
      invite.searchParams.set('token', token);
      studentIds.push(newUser.id);
      created.push({ name: row.name, email: row.email, setupUrl: invite.toString() });
    }

    const found = studentIds.length
      ? await tx.user.findMany({ where: { id: { in: studentIds }, role: 'student', status: 'active', collegeId: input.collegeId }, select: { id: true } })
      : [];
    const validIds = new Set(found.map((user) => user.id));
    for (const id of requestedIds) {
      if (!validIds.has(id)) invalid.push({ row: 0, value: id, reason: 'Student is unavailable or is not associated with the selected college' });
    }
    const ids = [...validIds];
    const existingEnrollments = ids.length
      ? await tx.enrollment.findMany({ where: { courseId: course.id, studentId: { in: ids } }, orderBy: { createdAt: 'asc' }, select: { id: true, studentId: true, status: true } })
      : [];
    const byStudent = new Map<string, typeof existingEnrollments>();
    for (const enrollment of existingEnrollments) byStudent.set(enrollment.studentId, [...(byStudent.get(enrollment.studentId) ?? []), enrollment]);

    let added = 0;
    let alreadyEnrolled = 0;
    const notifyStudentIds: string[] = [];
    for (const studentId of ids) {
      const current = byStudent.get(studentId) ?? [];
      if (current.some((enrollment) => enrollment.status === 'active' || enrollment.status === 'completed')) {
        alreadyEnrolled += 1;
        continue;
      }
      const pending = current.find((enrollment) => enrollment.status === 'pending_payment');
      if (pending) {
        await tx.enrollment.update({ where: { id: pending.id }, data: { status: 'active', paymentAmount: 0, paymentRef: `course-admin:${course.id}` } });
      } else {
        await tx.enrollment.create({ data: { studentId, courseId: course.id, status: 'active', paymentAmount: 0, paymentRef: `course-admin:${course.id}` } });
      }
      added += 1;
      notifyStudentIds.push(studentId);
    }

    if (notifyStudentIds.length) {
      await tx.notification.createMany({ data: notifyStudentIds.map((userId) => ({ userId, type: 'enrollment_decided', title: `You were enrolled in ${course.title}`, body: 'Your course is available in Student Courses.' })) });
      if (course.trainerId) {
        await tx.notification.create({ data: { userId: course.trainerId, type: 'enrollment_decided', title: `Students enrolled in ${course.title}`, body: `${notifyStudentIds.length} student${notifyStudentIds.length === 1 ? '' : 's'} joined your course roster.` } });
      }
    }
    return { added, alreadyMembers: alreadyEnrolled, created, notFound, invalid };
  });
  if (result.added > 0 && course.deliveryMode === 'offline') {
    await ensureSessionsForCourse(await requireCourse(course.id));
  }
  return result;
}
