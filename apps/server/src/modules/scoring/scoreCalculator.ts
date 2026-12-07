import { prisma } from '../../config/prisma.js';

export type ScoreCategory = 'events' | 'project' | 'mentor' | 'team';

export interface BuilderScoreBreakdown {
  builderScore: number;
  breakdown: {
    events: number;
    project: number;
    mentor: number;
    team: number;
  };
}

// builderScore = 0.2*events + 0.4*project + 0.3*mentor + 0.1*team (architecture doc §9).
const WEIGHTS: Record<ScoreCategory, number> = {
  events: 0.2,
  project: 0.4,
  mentor: 0.3,
  team: 0.1,
};

function capped(sum: number | null): number {
  return Math.min(100, sum ?? 0);
}

/** Computes a student's Builder Score (0–100) and per-category breakdown from ScoreEvent logs. */
export async function calculateBuilderScoreBreakdown(
  studentId: string
): Promise<BuilderScoreBreakdown> {
  const grouped = await prisma.scoreEvent.groupBy({
    by: ['category'],
    where: { studentId },
    _sum: { points: true },
    _avg: { points: true },
  });

  const sumByCategory = new Map<ScoreCategory, number | null>(
    grouped.map((g) => [g.category as ScoreCategory, g._sum.points])
  );
  const avgByCategory = new Map<ScoreCategory, number | null>(
    grouped.map((g) => [g.category as ScoreCategory, g._avg.points])
  );

  const events = capped(sumByCategory.get('events') ?? null);
  const project = capped(sumByCategory.get('project') ?? null);
  const mentor = Math.round(avgByCategory.get('mentor') ?? 0);
  const team = capped(sumByCategory.get('team') ?? null);

  const builderScore = Math.round(
    events * WEIGHTS.events +
      project * WEIGHTS.project +
      (avgByCategory.get('mentor') ?? 0) * WEIGHTS.mentor +
      team * WEIGHTS.team
  );

  return {
    builderScore,
    breakdown: { events, project, mentor, team },
  };
}

/** Recomputes and persists `StudentProfile.builderScore` for one student. */
export async function recomputeBuilderScore(studentId: string): Promise<BuilderScoreBreakdown> {
  const result = await calculateBuilderScoreBreakdown(studentId);
  await prisma.studentProfile.updateMany({
    where: { userId: studentId },
    data: { builderScore: result.builderScore },
  });
  return result;
}
