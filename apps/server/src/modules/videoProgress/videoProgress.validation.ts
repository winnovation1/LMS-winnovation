import { z } from 'zod';
import { MAX_VIDEO_SECONDS } from './videoProgress.policy.js';

// Fractional seconds are expected (the YouTube player reports them); the
// service rounds before storing into the Int columns.
export const upsertVideoProgressSchema = z.object({
  courseId: z.string().min(1),
  dayNumber: z.number().int().positive(),
  positionSeconds: z.number().finite().min(0).max(MAX_VIDEO_SECONDS),
  durationSeconds: z.number().finite().positive().max(MAX_VIDEO_SECONDS),
});

export type UpsertVideoProgressInput = z.infer<typeof upsertVideoProgressSchema>;

export const markLessonReadSchema = z.object({
  courseId: z.string().min(1),
  dayNumber: z.number().int().positive(),
});

export type MarkLessonReadInput = z.infer<typeof markLessonReadSchema>;
