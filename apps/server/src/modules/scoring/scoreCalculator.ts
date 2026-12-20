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

// A Citadel team runs 3 sprint cycles; each reviewed cycle earns up to a third
// of the Mentor category, mirroring how Project points accrue per completed cycle.
const TOTAL_SPRINT_CYCLES = 3;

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
  });

  const sumByCategory = new Map<ScoreCategory, number | null>(
    grouped.map((g) => [g.category as ScoreCategory, g._sum.points])
  );

  const events = capped(sumByCategory.get('events') ?? null);
  const project = capped(sumByCategory.get('project') ?? null);
  // Each review is stored as rating*20 (0–100). Spreading them over all 3 cycles
  // means one 5★ review is worth 33, and only a full set of reviews can reach 100.
  const mentor = capped((sumByCategory.get('mentor') ?? 0) / TOTAL_SPRINT_CYCLES);
  const team = capped(sumByCategory.get('team') ?? null);

  const builderScore = Math.round(
    events * WEIGHTS.events +
      project * WEIGHTS.project +
      mentor * WEIGHTS.mentor +
      team * WEIGHTS.team
  );

  return {
    builderScore,
    breakdown: { events, project, mentor: Math.round(mentor), team },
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
