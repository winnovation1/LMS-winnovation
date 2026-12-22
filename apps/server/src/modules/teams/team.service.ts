import { Role } from '@forge-loom/shared-types';
import type { Role as PrismaRole, Team, TeamMember } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import { toPrismaEnum } from '../../utils/prismaEnum.js';
import { ensureSprintsForTeam } from '../sprints/sprint.service.js';
import { calculateBuilderScoreBreakdown } from '../scoring/scoreCalculator.js';
import type { AuthenticatedUser } from '../../middleware/authenticate.js';
import type { CreateTeamInput, UpdateTeamInput } from './team.validation.js';
import { nameFromEmail } from '../users/displayName.js';

export type TeamWithMembers = Team & { members: TeamMember[] };

const MEMBERS_INCLUDE = { members: true };

async function resolveProblemStatementId(problemStatementId: string): Promise<string> {
  const problemStatement = await prisma.problemStatement.findFirst({
    where: { id: problemStatementId, status: 'open' },
  });
  if (!problemStatement) {
    throw new ApiError(400, 'No open problem statement found for the given id');
  }
  return problemStatement.id;
}

interface ResolvedMember {
  studentUserId: string;
  studentProfileId: string;
}

async function resolveMemberIds(collegeId: string, studentIds: string[]): Promise<ResolvedMember[]> {
  const profiles = await prisma.studentProfile.findMany({
    where: { userId: { in: studentIds }, collegeId },
  });
  if (profiles.length !== studentIds.length) {
    throw new ApiError(400, 'One or more student ids are invalid or not at this college');
  }
  return profiles.map((p) => ({ studentUserId: p.userId, studentProfileId: p.id }));
}

async function resolveRoleEmail(collegeId: string, email: string, role: Role): Promise<string> {
  const user = await prisma.user.findFirst({
    where: { email, role: toPrismaEnum<PrismaRole>(role), collegeId },
  });
  if (!user) {
    throw new ApiError(400, `No ${role} account found for ${email} at this college`);
  }
  return user.id;
}

export async function createTeam(
  collegeId: string,
  input: CreateTeamInput
): Promise<TeamWithMembers> {
  const members = input.memberStudentIds
    ? await resolveMemberIds(collegeId, input.memberStudentIds)
    : [];
  const mentorId = input.mentorEmail
    ? await resolveRoleEmail(collegeId, input.mentorEmail, Role.Mentor)
    : null;
  const trainerId = input.trainerEmail
    ? await resolveRoleEmail(collegeId, input.trainerEmail, Role.Trainer)
    : null;
  const problemStatementId = input.problemStatementId
    ? await resolveProblemStatementId(input.problemStatementId)
    : null;

  // No TrainerProfile.assignedTeams[] write here — that field was dropped as
  // redundant during Phase 1; `Team.trainerId` alone is the source of truth
  // (design doc §0.3).
  const team = await prisma.team.create({
    data: {
      name: input.name,
      collegeId,
      mentorId,
      trainerId,
      problemStatementId,
      members: { create: members },
    },
    include: MEMBERS_INCLUDE,
  });

  if (problemStatementId) {
    await ensureSprintsForTeam(team);
  }

  return team;
}

export interface TeamListFilter {
  collegeId?: string;
  trainerId?: string;
  mentorId?: string;
  memberStudentId?: string;
}

export async function listTeams(filter: TeamListFilter): Promise<TeamWithMembers[]> {
  return prisma.team.findMany({
    where: {
      ...(filter.collegeId && { collegeId: filter.collegeId }),
      ...(filter.trainerId && { trainerId: filter.trainerId }),
      ...(filter.mentorId && { mentorId: filter.mentorId }),
      ...(filter.memberStudentId && {
        members: { some: { studentUserId: filter.memberStudentId } },
      }),
    },
    orderBy: { createdAt: 'desc' },
    include: MEMBERS_INCLUDE,
  });
}

function canManageTeam(team: Team, viewer: AuthenticatedUser): boolean {
  if (viewer.role === Role.CollegeAdmin) {
    return team.collegeId === viewer.collegeId;
  }
  if (viewer.role === Role.Trainer) {
    return team.trainerId === viewer.userId;
  }
  return false;
}

export async function getMentorAssignedStudents(mentorUserId: string) {
  const mentorProfile = await prisma.mentorProfile.findUnique({
    where: { userId: mentorUserId },
  });

  const profiles = await prisma.studentProfile.findMany({
    where: {
      OR: [
        ...(mentorProfile ? [{ mentorId: mentorProfile.id }] : []),
        { teamMemberships: { some: { team: { mentorId: mentorUserId } } } },
      ],
    },
    include: {
      user: true,
      teamMemberships: {
        include: {
          team: {
            include: {
              problemStatement: true,
              sprints: true,
            },
          },
        },
      },
    },
  });

  return profiles;
}

function formatShortDate(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export async function getMentorAssignedStudentsView(mentorUserId: string) {
  const profiles = await getMentorAssignedStudents(mentorUserId);
  if (profiles.length === 0) {
    return { students: [], profiles: {} };
  }

  const studentUserIds = profiles.map((p) => p.userId);
  const teamIds = Array.from(
    new Set(profiles.flatMap((p) => p.teamMemberships.map((m) => m.teamId)))
  );

  // Batch related data sequentially to avoid concurrent Neon wake spikes while eliminating N+1 queries.
  const enrollments = await prisma.enrollment.findMany({
    where: {
      studentId: { in: studentUserIds },
      status: { in: ['active', 'completed'] },
    },
    include: {
      course: {
        include: {
          syllabus: { select: { id: true } },
          sessions: { select: { id: true } },
        },
      },
    },
  });

  const videoProgress = await prisma.videoProgress.findMany({
    where: { studentId: { in: studentUserIds }, completed: true },
    select: { studentId: true, courseId: true },
  });

  const attendanceRecords = await prisma.attendanceRecord.findMany({
    where: {
      studentId: { in: studentUserIds },
      status: { in: ['present', 'excused'] },
    },
    include: { session: { select: { courseId: true } } },
  });

  const submissions =
    teamIds.length > 0
      ? await prisma.milestoneSubmission.findMany({
          where: { teamId: { in: teamIds } },
          include: {
            sprint: { select: { cycleNumber: true } },
            mentorFeedback: { orderBy: { createdAt: 'desc' } },
          },
        })
      : [];

  const bookings = await prisma.booking.findMany({
    where: {
      OR: [
        { requesterId: { in: studentUserIds }, mentorId: mentorUserId },
        { requesterId: mentorUserId, mentorId: { in: studentUserIds } },
        { attendeeIds: { hasSome: studentUserIds }, mentorId: mentorUserId },
      ],
    },
    orderBy: { scheduledAt: 'asc' },
  });

  const now = new Date();
  const profileMap: Record<string, unknown> = {};
  const students = [];

  for (const p of profiles) {
    const primaryTeam = p.teamMemberships[0]?.team;
    const sprints = primaryTeam?.sprints ?? [];
    const avgSprintProgress =
      sprints.length > 0
        ? Math.round(sprints.reduce((acc, s) => acc + s.progressPercent, 0) / sprints.length)
        : 0;

    const status =
      avgSprintProgress >= 50 ? 'on_track' : avgSprintProgress > 0 ? 'at_risk' : 'not_started';

    const scoreSummary = await calculateBuilderScoreBreakdown(p.userId);
    const effectiveScore =
      scoreSummary.builderScore > 0 || p.builderScore === 0
        ? scoreSummary.builderScore
        : Math.min(100, p.builderScore);

    // Build course completion list (Citadel project + real active/completed LMS courses)
    const courses: Array<{ name: string; progressPercent: number }> = [];
    if (primaryTeam) {
      courses.push({
        name: primaryTeam.problemStatement?.title ?? p.course ?? 'Citadel Project',
        progressPercent: avgSprintProgress,
      });
    }

    const studentEnrollments = enrollments.filter((e) => e.studentId === p.userId);
    for (const enrollment of studentEnrollments) {
      let progressPercent = 0;
      if (enrollment.status === 'completed') {
        progressPercent = 100;
      } else if (enrollment.course.deliveryMode === 'offline') {
        const total =
          enrollment.course.syllabus.length > 0
            ? enrollment.course.syllabus.length
            : enrollment.course.sessions.length;
        const creditedSessionIds = new Set(
          attendanceRecords
            .filter((r) => r.studentId === p.userId && r.session.courseId === enrollment.courseId)
            .map((r) => r.sessionId)
        );
        progressPercent =
          total > 0 ? Math.min(100, Math.round((creditedSessionIds.size / total) * 100)) : 0;
      } else {
        const total = enrollment.course.syllabus.length;
        const done = videoProgress.filter(
          (v) => v.studentId === p.userId && v.courseId === enrollment.courseId
        ).length;
        progressPercent = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
      }

      courses.push({
        name: enrollment.course.title,
        progressPercent,
      });
    }

    if (courses.length === 0) {
      courses.push({
        name: p.course ?? 'Citadel Project',
        progressPercent: avgSprintProgress,
      });
    }

    // Bookings for this student (including multi-student group sessions via attendeeIds)
    const studentBookings = bookings.filter(
      (b) =>
        b.requesterId === p.userId ||
        b.mentorId === p.userId ||
        b.attendeeIds.includes(p.userId)
    );
    const nextBooking = studentBookings.find(
      (b) => b.status === 'upcoming' && b.scheduledAt.getTime() >= now.getTime()
    );

    const upcomingSessionLabel = nextBooking
      ? `${formatShortDate(nextBooking.scheduledAt)} · ${nextBooking.scheduledAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
      : 'No upcoming session';

    // Combine milestone sprint feedback + completed session feedback notes, sorted newest first
    const studentTeamIds = new Set(p.teamMemberships.map((m) => m.teamId));
    const milestoneEntries = submissions
      .filter((s) => studentTeamIds.has(s.teamId))
      .flatMap((s) =>
        s.mentorFeedback.map((fb) => ({
          dateLabel: formatShortDate(fb.createdAt),
          note: `Sprint Cycle ${s.sprint.cycleNumber}: ${fb.comment}`,
          rating: fb.rating ?? 5,
          source: 'milestone' as const,
          sortTime: fb.createdAt.getTime(),
        }))
      );

    const sessionEntries = studentBookings
      .filter((b) => b.status === 'completed')
      .map((b) => ({
        dateLabel: formatShortDate(b.scheduledAt),
        note:
          b.note ||
          `Reviewed deliverables and scope for: "${b.title}". Student demonstrates solid progress.`,
        rating: 5,
        source: 'session' as const,
        sortTime: b.scheduledAt.getTime(),
      }));

    // Derive session attendance counts from mentor session Attendance notes across completed bookings
    const studentEmailLower = p.user.email.toLowerCase();
    let attendanceSessionCount = 0;
    let attendancePresentCount = 0;
    for (const b of bookings) {
      if (b.status !== 'completed' || !b.note || !b.note.includes('Attendance:')) continue;
      const pattern = /\(([^()]+)\)\s*\[(Present|Absent)\]/gi;
      let match: RegExpExecArray | null = pattern.exec(b.note);
      let recordedInBooking: 'present' | 'absent' | null = null;
      while (match !== null) {
        if (match[1]?.trim().toLowerCase() === studentEmailLower) {
          recordedInBooking = match[2]?.toLowerCase() === 'present' ? 'present' : 'absent';
        }
        match = pattern.exec(b.note);
      }
      if (recordedInBooking !== null) {
        attendanceSessionCount += 1;
        if (recordedInBooking === 'present') {
          attendancePresentCount += 1;
        }
      }
    }

    const mergedFeedback = [...milestoneEntries, ...sessionEntries]
      .sort((a, b) => b.sortTime - a.sortTime)
      .slice(0, 8)
      .map(({ sortTime: _sortTime, ...rest }) => rest);

    const latestTimestamp = Math.max(
      0,
      ...milestoneEntries.map((m) => m.sortTime),
      ...sessionEntries.map((s) => s.sortTime)
    );
    const lastActivityLabel =
      latestTimestamp > 0 ? formatShortDate(new Date(latestTimestamp)) : 'Recent';

    students.push({
      id: p.userId,
      name: p.name,
      email: p.user.email,
      team: primaryTeam?.name ?? 'No Team',
      course: courses[0]?.name ?? 'Citadel Project',
      courseProgressPercent: courses[0]?.progressPercent ?? avgSprintProgress,
      score: effectiveScore,
      skills: p.skills,
      domain: p.domain,
      linkedIn: p.linkedIn,
      attendancePresentCount,
      attendanceSessionCount,
      lastActivityLabel,
      status,
    });

    profileMap[p.userId] = {
      id: p.userId,
      name: p.name,
      email: p.user.email,
      team: primaryTeam?.name ?? 'No Team',
      builderScore: effectiveScore,
      scoreBreakdown: scoreSummary.breakdown,
      skills: p.skills,
      domain: p.domain,
      linkedIn: p.linkedIn,
      attendancePresentCount,
      attendanceSessionCount,
      courses,
      upcomingSessionLabel,
      feedbackHistory: mergedFeedback,
    };
  }

  return { students, profiles: profileMap };
}

export async function updateTeam(
  teamId: string,
  viewer: AuthenticatedUser,
  input: UpdateTeamInput
): Promise<TeamWithMembers> {
  const team = await prisma.team.findUnique({ where: { id: teamId } });
  if (!team) {
    throw new ApiError(404, 'Team not found');
  }
  if (!canManageTeam(team, viewer)) {
    throw new ApiError(403, 'You do not have access to this team');
  }

  const collegeId = team.collegeId;

  const fieldUpdates = {
    ...(input.name !== undefined && { name: input.name }),
    ...(input.mentorEmail !== undefined && {
      mentorId: await resolveRoleEmail(collegeId, input.mentorEmail, Role.Mentor),
    }),
    ...(input.trainerEmail !== undefined && {
      trainerId: await resolveRoleEmail(collegeId, input.trainerEmail, Role.Trainer),
    }),
    ...(input.problemStatementId !== undefined && {
      problemStatementId: await resolveProblemStatementId(input.problemStatementId),
    }),
  };

  if (input.memberStudentIds !== undefined) {
    // Whole list replaced on update, matching the original Mongoose behavior.
    const members = await resolveMemberIds(collegeId, input.memberStudentIds);
    await prisma.$transaction([
      prisma.teamMember.deleteMany({ where: { teamId } }),
      prisma.team.update({
        where: { id: teamId },
        data: { ...fieldUpdates, members: { create: members } },
      }),
    ]);
  } else if (Object.keys(fieldUpdates).length > 0) {
    await prisma.team.update({ where: { id: teamId }, data: fieldUpdates });
  }

  const updated = await prisma.team.findUniqueOrThrow({
    where: { id: teamId },
    include: MEMBERS_INCLUDE,
  });

  // Materializing sprints is idempotent (no-op if they already exist) — safe
  // to call on every update, not just the update that first sets the field.
  if (updated.problemStatementId) {
    await ensureSprintsForTeam(updated);
  }

  return updated;
}

/** College people for the Manage Teams pickers (College Admin / Trainer). */
export async function getTeamOptions(collegeId: string) {
  const users = await prisma.user.findMany({
    where: { collegeId, role: { in: ['student', 'mentor', 'trainer'] }, status: { not: 'suspended' } },
    select: { id: true, email: true, role: true, studentProfile: { select: { name: true } } },
    orderBy: { email: 'asc' },
  });
  const named = (u: (typeof users)[number]) => ({
    id: u.id,
    email: u.email,
    name: u.studentProfile?.name || nameFromEmail(u.email),
  });
  return {
    students: users.filter((u) => u.role === 'student').map(named),
    mentors: users.filter((u) => u.role === 'mentor').map(named),
    trainers: users.filter((u) => u.role === 'trainer').map(named),
  };
}

/**
 * Keeps Mentor Rankings consistent with team assignment: members of a team
 * with a mentor get that mentor on their StudentProfile.
 */
export async function syncTeamMentor(teamId: string): Promise<void> {
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    include: { members: { select: { studentUserId: true } } },
  });
  if (!team?.mentorId || team.members.length === 0) return;
  const mentorProfile = await prisma.mentorProfile.findUnique({ where: { userId: team.mentorId } });
  if (!mentorProfile) return;
  await prisma.studentProfile.updateMany({
    where: { userId: { in: team.members.map((m) => m.studentUserId) } },
    data: { mentorId: mentorProfile.id },
  });
}
