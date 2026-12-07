import type { ScoreCategory as PrismaScoreCategory } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { toPrismaEnum } from '../../utils/prismaEnum.js';
import { enqueueScoreRecompute } from '../../jobs/scoreQueue.js';
import { recomputeBuilderScore, type ScoreCategory } from './scoreCalculator.js';

export type { ScoreCategory };

export async function recordScoreEvent(
  studentId: string,
  category: ScoreCategory,
  points: number,
  reason: string,
  sourceRef?: string
): Promise<void> {
  await prisma.scoreEvent.create({
    data: {
      studentId,
      category: toPrismaEnum<PrismaScoreCategory>(category),
      points,
      reason,
      sourceRef,
    },
  });
  // Recompute immediately so UI reads reflect new feedback/sprint points without waiting
  // on background queue lag, while still enqueuing the worker job when Redis is active.
  await recomputeBuilderScore(studentId);
  try {
    await enqueueScoreRecompute(studentId);
  } catch {
    // Worker queue is best-effort once synchronous recompute has already updated Postgres.
  }
}
