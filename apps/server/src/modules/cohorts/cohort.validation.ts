import { z } from 'zod';

const isoDate = z
  .string()
  .min(1)
  .refine((v) => !Number.isNaN(new Date(v).getTime()), 'Must be a valid date');

const optionalId = z.string().min(1).nullable().optional();

export const createCohortSchema = z
  .object({
    collegeId: z.string().min(1, 'College is required'),
    name: z.string().trim().min(2, 'Batch name is required').max(120),
    description: z.string().max(1000).nullable().optional(),
    startDate: isoDate,
    endDate: isoDate,
    status: z.enum(['active', 'archived']).default('active'),
    courseId: optionalId,
    trainerId: optionalId,
    mentorId: optionalId,
    studentIds: z.array(z.string().min(1)).max(1000).optional(),
  })
  .refine((v) => new Date(v.endDate) >= new Date(v.startDate), {
    message: 'End date must be on or after the start date',
    path: ['endDate'],
  });

export const updateCohortSchema = z.object({
  collegeId: z.string().min(1).optional(),
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().max(1000).nullable().optional(),
  startDate: isoDate.optional(),
  endDate: isoDate.optional(),
  status: z.enum(['active', 'archived']).optional(),
  courseId: optionalId,
  trainerId: optionalId,
  mentorId: optionalId,
});

export const updateCohortPhaseSchema = z.object({
  phase: z.enum(['activation', 'bootcamp', 'citadel']),
});

export const assignCohortMentorSchema = z.object({
  mentorId: z.string().min(1).nullable(),
});

export const addCohortMembersSchema = z.object({
  studentIds: z.array(z.string().min(1)).min(1, 'Select at least one student').max(1000),
});

export const importCohortMembersSchema = z.object({
  rows: z
    .array(z.object({ name: z.string().max(120).optional(), email: z.string().max(254) }))
    .min(1, 'The sheet has no rows')
    .max(2000, 'Import at most 2000 rows at a time'),
  createMissing: z.boolean().default(false),
});

export type CreateCohortInput = z.infer<typeof createCohortSchema>;
export type UpdateCohortInput = z.infer<typeof updateCohortSchema>;
export type UpdateCohortPhaseInput = z.infer<typeof updateCohortPhaseSchema>;
export type AssignCohortMentorInput = z.infer<typeof assignCohortMentorSchema>;
export type AddCohortMembersInput = z.infer<typeof addCohortMembersSchema>;
export type ImportCohortMembersInput = z.infer<typeof importCohortMembersSchema>;
