import { z } from 'zod';

export const noticeCategorySchema = z.enum([
  'general_announcement',
  'academic_update',
  'important_information',
  'examination',
  'event',
  'holiday',
  'emergency_notice',
]);

export const noticePrioritySchema = z.enum(['normal', 'important', 'urgent']);

export const createNoticeSchema = z.object({
  title: z.string().trim().min(1, 'Enter a notice title').max(160),
  description: z.string().trim().min(1, 'Enter the full notice message').max(10_000),
  collegeId: z.string().trim().min(1),
  category: noticeCategorySchema,
  priority: noticePrioritySchema,
  idempotencyKey: z.string().trim().min(16).max(100),
});

export type CreateNoticeInput = z.infer<typeof createNoticeSchema>;
