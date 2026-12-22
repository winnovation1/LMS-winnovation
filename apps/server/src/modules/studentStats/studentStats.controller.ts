import type { Request, Response } from 'express';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import { calculateBuilderScoreBreakdown } from '../scoring/scoreCalculator.js';

export async function getMyStats(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw new ApiError(401, 'Not authenticated');
  }
  const userId = req.user.userId;

  const [
    profile,
    coursesEnrolled,
    completedSprintTasks,
    completedVideos,
    scoreSummary,
    recentScoreEvents,
  ] = await Promise.all([
    prisma.studentProfile.findUnique({ where: { userId } }),
    prisma.enrollment.count({
      where: { studentId: userId, status: { in: ['active', 'completed'] } },
    }),
    prisma.sprintTask.count({
      where: {
        status: 'completed',
        sprint: { team: { members: { some: { studentUserId: userId } } } },
      },
    }),
    prisma.videoProgress.count({
      where: { studentId: userId, completed: true },
    }),
    calculateBuilderScoreBreakdown(userId),
    prisma.scoreEvent.findMany({
      where: { studentId: userId },
      orderBy: { createdAt: 'desc' },
      take: 6,
      select: {
        id: true,
        category: true,
        points: true,
        reason: true,
        createdAt: true,
      },
    }),
  ]);

  res.json({
    coursesEnrolled,
    tasksCompleted: completedSprintTasks + completedVideos,
    currentStreak: profile?.currentStreak ?? 0,
    xpEarned: profile?.xp ?? 0,
    builderScore: scoreSummary.builderScore,
    scoreBreakdown: scoreSummary.breakdown,
    scoreWeights: { events: 20, project: 40, mentor: 30, team: 10 },
    recentScoreEvents: recentScoreEvents.map((event) => ({
      id: event.id,
      category: event.category,
      points: event.points,
      reason: event.reason,
      createdAt: event.createdAt.toISOString(),
    })),
  });
}