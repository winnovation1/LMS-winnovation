import { randomBytes } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { Role } from '@forge-loom/shared-types';
import type { Role as PrismaRole } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { authenticate, type AuthenticatedUser } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { ApiError } from '../../utils/ApiError.js';
import { hashPassword } from '../../utils/password.js';
import { toPrismaEnum } from '../../utils/prismaEnum.js';

/**
 * Mentor Panel — add a student to the mentor's roster and keep mentee
 * details (name, domain, skills, LinkedIn, team) up to date. Scoped to the
 * mentor's own college; a student is "the mentor's" when their profile
 * points at the mentor or they sit in one of the mentor's teams.
 */

const skills = z.array(z.string().trim().min(1).max(60)).max(30);
const linkedIn = z
  .string()
  .trim()
  .url('Enter a full LinkedIn URL')
  .refine((v) => /linkedin\.com/i.test(v), 'Enter a LinkedIn profile URL')
  .nullable()
  .optional()
  .or(z.literal('').transform(() => null));

const addSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(120),
  email: z.string().trim().email('Enter a valid email address'),
  domain: z.string().trim().max(120).nullable().optional(),
  skills: skills.optional(),
  linkedIn,
  teamId: z.string().min(1).nullable().optional(),
});

const updateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  domain: z.string().trim().max(120).nullable().optional(),
  skills: skills.optional(),
  linkedIn,
  teamId: z.string().min(1).nullable().optional(),
});

function requireMentor(req: Request): AuthenticatedUser & { collegeId: string } {
  const user = req.user;
  if (!user) throw new ApiError(401, 'Not authenticated');
  if (!user.collegeId) throw new ApiError(403, 'This account is not associated with a college');
  return user as AuthenticatedUser & { collegeId: string };
}

async function mentorProfileFor(userId: string, collegeId: string) {
  return (
    (await prisma.mentorProfile.findUnique({ where: { userId } })) ??
    prisma.mentorProfile.create({ data: { userId, collegeId } })
  );
}

async function assertOwnTeam(teamId: string, mentorUserId: string): Promise<void> {
  const team = await prisma.team.findFirst({ where: { id: teamId, mentorId: mentorUserId } });
  if (!team) throw new ApiError(400, 'You can only place students in your own teams');
}

/** Puts the student in `teamId`, taking them out of the mentor's other teams. */
async function placeInTeam(
  teamId: string | null | undefined,
  mentorUserId: string,
  student: { userId: string; id: string }
): Promise<void> {
  if (teamId === undefined) return;
  await prisma.teamMember.deleteMany({
    where: {
      studentUserId: student.userId,
      team: { mentorId: mentorUserId },
      ...(teamId && { NOT: { teamId } }),
    },
  });
  if (teamId) {
    await prisma.teamMember.upsert({
      where: { teamId_studentUserId: { teamId, studentUserId: student.userId } },
      create: { teamId, studentUserId: student.userId, studentProfileId: student.id },
      update: { studentProfileId: student.id },
    });
  }
}

function studentResponse(profile: {
  id: string;
  userId: string;
  name: string;
  domain: string | null;
  skills: string[];
  linkedIn: string | null;
}, email: string) {
  return {
    studentProfileId: profile.id,
    userId: profile.userId,
    name: profile.name,
    email,
    domain: profile.domain,
    skills: profile.skills,
    linkedIn: profile.linkedIn,
  };
}

async function addStudent(req: Request, res: Response): Promise<void> {
  const mentor = requireMentor(req);
  const input = addSchema.parse(req.body);
  const mentorProfile = await mentorProfileFor(mentor.userId, mentor.collegeId);
  if (input.teamId) await assertOwnTeam(input.teamId, mentor.userId);

  const email = input.email.toLowerCase();
  const existing = await prisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
    include: { studentProfile: true },
  });

  let temporaryPassword: string | null = null;
  let profile;

  if (existing) {
    if (existing.role !== 'student' || !existing.studentProfile) {
      throw new ApiError(409, 'This email belongs to an account that is not a student');
    }
    if (existing.collegeId && existing.collegeId !== mentor.collegeId) {
      throw new ApiError(409, 'This student belongs to another college');
    }
    profile = await prisma.studentProfile.update({
      where: { id: existing.studentProfile.id },
      data: {
        name: input.name,
        mentorId: mentorProfile.id,
        collegeId: mentor.collegeId,
        ...(input.domain !== undefined && { domain: input.domain || null }),
        ...(input.skills !== undefined && { skills: input.skills }),
        ...(input.linkedIn !== undefined && { linkedIn: input.linkedIn || null }),
      },
    });
  } else {
    temporaryPassword = `${randomBytes(8).toString('base64url').slice(0, 10)}7`;
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword(temporaryPassword),
        role: toPrismaEnum<PrismaRole>(Role.Student),
        collegeId: mentor.collegeId,
        studentProfile: {
          create: {
            name: input.name,
            collegeId: mentor.collegeId,
            mentorId: mentorProfile.id,
            domain: input.domain || null,
            skills: input.skills ?? [],
            linkedIn: input.linkedIn || null,
          },
        },
      },
      include: { studentProfile: true },
    });
    profile = user.studentProfile!;
  }

  await placeInTeam(input.teamId, mentor.userId, profile);
  res.status(existing ? 200 : 201).json({
    student: studentResponse(profile, email),
    linkedExisting: Boolean(existing),
    temporaryPassword,
  });
}

async function updateStudent(req: Request, res: Response): Promise<void> {
  const mentor = requireMentor(req);
  const input = updateSchema.parse(req.body);
  const studentProfileId = req.params.studentProfileId;
  if (!studentProfileId) throw new ApiError(400, 'Missing student id');

  const mentorProfile = await prisma.mentorProfile.findUnique({ where: { userId: mentor.userId } });
  const profile = await prisma.studentProfile.findFirst({
    where: {
      // Accepts the StudentProfile id or the student's user id.
      AND: [{ OR: [{ id: studentProfileId }, { userId: studentProfileId }] }],
      OR: [
        ...(mentorProfile ? [{ mentorId: mentorProfile.id }] : []),
        { teamMemberships: { some: { team: { mentorId: mentor.userId } } } },
      ],
    },
    include: { user: { select: { email: true } } },
  });
  if (!profile) throw new ApiError(404, 'Student not found in your roster');
  if (input.teamId) await assertOwnTeam(input.teamId, mentor.userId);

  const updated = await prisma.studentProfile.update({
    where: { id: profile.id },
    data: {
      ...(input.name !== undefined && { name: input.name }),
      ...(input.domain !== undefined && { domain: input.domain || null }),
      ...(input.skills !== undefined && { skills: input.skills }),
      ...(input.linkedIn !== undefined && { linkedIn: input.linkedIn || null }),
    },
  });
  await placeInTeam(input.teamId, mentor.userId, updated);
  res.json({ student: studentResponse(updated, profile.user.email) });
}

export const mentorStudentRouter = Router();

mentorStudentRouter.post(
  '/students',
  authenticate,
  authorize(Role.Mentor),
  asyncHandler(addStudent)
);
mentorStudentRouter.patch(
  '/students/:studentProfileId',
  authenticate,
  authorize(Role.Mentor),
  asyncHandler(updateStudent)
);
