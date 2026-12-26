import { createHash, randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { env } from '../../config/env.js';
import type { AuthenticatedUser } from '../../middleware/authenticate.js';
import { ApiError } from '../../utils/ApiError.js';
import { sendTestInvitationEmail } from './testPanel.email.js';
import type { CreateInvitationInput } from './testPanel.validation.js';

const assignmentSelect = {
  id: true,
  testId: true,
  candidateName: true,
  candidateEmail: true,
  status: true,
  emailStatus: true,
  sentAt: true,
  expiresAt: true,
  acceptedAt: true,
  revokedAt: true,
  lastEmailError: true,
  createdAt: true,
  updatedAt: true,
  test: { select: { id: true, title: true, description: true, instructions: true, durationMinutes: true, status: true } },
  createdBy: { select: { id: true, email: true } },
} as const;

function createInvitationToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  return { token, tokenHash };
}

function hashInvitationToken(token: string): string {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) throw new ApiError(404, 'Invitation not found');
  return createHash('sha256').update(token).digest('hex');
}

function expiryFromNow(days = Math.ceil(env.testPanel.invitationTtlHours / 24)): Date {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

async function deliverInvitation(
  assignmentId: string,
  token: string,
  candidate: { name: string; email: string },
  test: { title: string; durationMinutes: number; instructions: string | null },
  expiresAt: Date
) {
  const invitationUrl = `${env.testPanel.publicUrl}/test-invitation/${encodeURIComponent(token)}`;
  try {
    await sendTestInvitationEmail({
      to: candidate.email,
      candidateName: candidate.name,
      testTitle: test.title,
      durationMinutes: test.durationMinutes,
      instructions: test.instructions,
      expiresAt,
      invitationUrl,
    });
    return prisma.testPanelAssignment.update({
      where: { id: assignmentId },
      data: { emailStatus: 'sent', sentAt: new Date(), lastEmailError: null },
      select: assignmentSelect,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Email delivery failed. Please retry.';
    return prisma.testPanelAssignment.update({
      where: { id: assignmentId },
      data: { emailStatus: 'failed', lastEmailError: message.slice(0, 500) },
      select: assignmentSelect,
    });
  }
}

export async function listAssignments() {
  await prisma.testPanelAssignment.updateMany({
    where: { status: 'invited', expiresAt: { lte: new Date() } },
    data: { status: 'expired' },
  });
  return prisma.testPanelAssignment.findMany({
    select: assignmentSelect,
    orderBy: { createdAt: 'desc' },
  });
}

export async function createInvitation(viewer: AuthenticatedUser, input: CreateInvitationInput) {
  const test = await prisma.testPanelTest.findUnique({
    where: { id: input.testId },
    select: { id: true, title: true, instructions: true, durationMinutes: true, status: true, _count: { select: { questions: true } } },
  });
  if (!test) throw new ApiError(404, 'Test not found');
  if (test.status !== 'published') throw new ApiError(409, 'Publish this test before inviting candidates');
  if (test._count.questions === 0) throw new ApiError(400, 'Add questions before inviting candidates');
  const questions = await prisma.testPanelQuestion.findMany({ where: { testId: test.id }, select: { type: true, correctAnswer: true } });
  const missingAnswerKeys = questions.filter((question) => question.type !== 'short_answer' && question.correctAnswer === null).length;
  if (missingAnswerKeys > 0) throw new ApiError(400, `Complete the answer key for ${missingAnswerKeys} objective question(s) before inviting candidates`);

  const candidate = {
    name: input.candidateName.trim(),
    email: input.candidateEmail.trim().toLowerCase(),
  };
  const { token, tokenHash } = createInvitationToken();
  const expiresAt = input.expiresInDays ? expiryFromNow(input.expiresInDays) : expiryFromNow();

  let assignmentId: string;
  try {
    const assignment = await prisma.testPanelAssignment.create({
      data: {
        testId: test.id,
        candidateName: candidate.name,
        candidateEmail: candidate.email,
        tokenHash,
        expiresAt,
        createdById: viewer.userId,
      },
      select: { id: true },
    });
    assignmentId = assignment.id;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ApiError(409, 'This email address has already been invited to this test. Use Resend on the existing invitation.');
    }
    throw error;
  }

  return deliverInvitation(assignmentId, token, candidate, test, expiresAt);
}

export async function resendInvitation(assignmentId: string) {
  const existing = await prisma.testPanelAssignment.findUnique({ where: { id: assignmentId }, select: assignmentSelect });
  if (!existing) throw new ApiError(404, 'Invitation not found');
  if (existing.status === 'accepted') throw new ApiError(409, 'This candidate has already accepted the invitation');
  if (existing.test.status !== 'published') throw new ApiError(409, 'Republish the test before sending another invitation');

  const { token, tokenHash } = createInvitationToken();
  const expiresAt = expiryFromNow();
  const updated = await prisma.testPanelAssignment.update({
    where: { id: assignmentId },
    data: {
      tokenHash,
      status: 'invited',
      emailStatus: 'pending',
      expiresAt,
      acceptedAt: null,
      revokedAt: null,
      lastEmailError: null,
    },
  });

  return deliverInvitation(
    updated.id,
    token,
    { name: updated.candidateName, email: updated.candidateEmail },
    existing.test,
    expiresAt
  );
}

export async function revokeInvitation(assignmentId: string) {
  const existing = await prisma.testPanelAssignment.findUnique({ where: { id: assignmentId }, select: { id: true, status: true } });
  if (!existing) throw new ApiError(404, 'Invitation not found');
  if (existing.status === 'revoked') return;
  await prisma.testPanelAssignment.update({
    where: { id: assignmentId },
    data: { status: 'revoked', revokedAt: new Date() },
  });
}

async function findInvitationByToken(token: string) {
  const tokenHash = hashInvitationToken(token);
  const assignment = await prisma.testPanelAssignment.findUnique({
    where: { tokenHash },
    include: {
      test: {
        select: {
          id: true,
          title: true,
          description: true,
          instructions: true,
          durationMinutes: true,
          status: true,
          _count: { select: { questions: true } },
        },
      },
    },
  });
  if (!assignment) throw new ApiError(404, 'This invitation link is invalid');
  if (assignment.status === 'revoked') throw new ApiError(410, 'This invitation has been revoked');
  if (assignment.status === 'expired' || (assignment.status === 'invited' && assignment.expiresAt <= new Date())) {
    if (assignment.status !== 'expired') {
      await prisma.testPanelAssignment.update({ where: { id: assignment.id }, data: { status: 'expired' } });
    }
    throw new ApiError(410, 'This invitation has expired. Contact the assessment team for a new link.');
  }
  if (assignment.emailStatus === 'failed') throw new ApiError(404, 'This invitation is not active. Contact the person who assigned the test.');
  return assignment;
}

function toPublicInvitation(assignment: Awaited<ReturnType<typeof findInvitationByToken>>) {
  const email = assignment.candidateEmail;
  const [localPart, domain] = email.split('@');
  const maskedEmail = localPart && domain
    ? `${localPart.slice(0, 1)}${'*'.repeat(Math.max(2, Math.min(6, localPart.length - 1)))}@${domain}`
    : 'your invited email address';
  return {
    candidateName: assignment.candidateName,
    candidateEmailMasked: maskedEmail,
    status: assignment.status,
    expiresAt: assignment.expiresAt,
    acceptedAt: assignment.acceptedAt,
    test: {
      title: assignment.test.title,
      description: assignment.test.description,
      instructions: assignment.test.instructions,
      durationMinutes: assignment.test.durationMinutes,
      questionCount: assignment.test._count.questions,
    },
  };
}

export async function getPublicInvitation(token: string) {
  const assignment = await findInvitationByToken(token);
  return toPublicInvitation(assignment);
}

export async function acceptPublicInvitation(token: string) {
  const assignment = await findInvitationByToken(token);
  if (assignment.status === 'accepted') return toPublicInvitation(assignment);
  const result = await prisma.testPanelAssignment.updateMany({
    where: { id: assignment.id, status: 'invited', expiresAt: { gt: new Date() } },
    data: { status: 'accepted', acceptedAt: new Date() },
  });
  if (result.count === 0) {
    const refreshed = await prisma.testPanelAssignment.findUnique({ where: { id: assignment.id } });
    if (!refreshed || refreshed.status !== 'accepted') throw new ApiError(409, 'This invitation can no longer be accepted');
  }
  const accepted = await findInvitationByToken(token);
  return toPublicInvitation(accepted);
}
