import { z } from 'zod';

const httpUrlSchema = z
  .string()
  .trim()
  .refine((val) => {
    try {
      const parsed = new URL(val);
      return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname);
    } catch {
      return false;
    }
  }, 'Each deliverable link must be a valid http:// or https:// URL');

const validDateStringSchema = z
  .string()
  .refine((val) => !Number.isNaN(Date.parse(val)), 'Invalid demo date');

export const replaceTasksSchema = z.object({
  tasks: z.array(
    z.object({
      title: z.string().trim().min(1, 'Task title is required'),
      status: z.enum(['pending', 'in_progress', 'completed']),
      dueDate: z.string().min(1),
    })
  ),
});

export const submitMilestoneSchema = z.object({
  artifactUrls: z
    .array(httpUrlSchema)
    .min(1, 'Provide at least one valid deliverable link'),
  demoDate: validDateStringSchema.optional(),
});

export const updateMilestoneSchema = z.object({
  artifactUrls: z
    .array(httpUrlSchema)
    .min(1, 'Provide at least one valid deliverable link'),
  demoDate: validDateStringSchema.nullable().optional(),
});

export const addFeedbackSchema = z.object({
  comment: z.string().trim().min(1, 'Feedback comment is required'),
  rating: z.number().int().min(1).max(5).optional(),
});

export type ReplaceTasksInput = z.infer<typeof replaceTasksSchema>;
export type SubmitMilestoneInput = z.infer<typeof submitMilestoneSchema>;
export type UpdateMilestoneInput = z.infer<typeof updateMilestoneSchema>;
export type AddFeedbackInput = z.infer<typeof addFeedbackSchema>;
