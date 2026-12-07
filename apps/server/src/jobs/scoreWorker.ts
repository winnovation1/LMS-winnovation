import { Worker, type Job } from 'bullmq';
import { redis } from '../config/redis.js';
import { SCORE_QUEUE_NAME, RECOMPUTE_SCORE_JOB, type RecomputeScoreJobData } from './scoreQueue.js';
import { recomputeBuilderScore } from '../modules/scoring/scoreCalculator.js';

export { recomputeBuilderScore };

export function startScoreWorker(): Worker<RecomputeScoreJobData> {
  return new Worker<RecomputeScoreJobData>(
    SCORE_QUEUE_NAME,
    async (job: Job<RecomputeScoreJobData>) => {
      if (job.name === RECOMPUTE_SCORE_JOB) {
        await recomputeBuilderScore(job.data.studentId);
      }
    },
    { connection: redis }
  );
}
