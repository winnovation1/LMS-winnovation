import { z } from 'zod';

export const courseAdminEnrollmentSchema = z.object({
  courseId: z.string().min(1),
  collegeId: z.string().min(1).optional(),
  batchId: z.string().min(1).nullable().optional(),
  studentIds: z.array(z.string().min(1)).max(1000).optional(),
  rows: z.array(z.object({ name: z.string().max(120).optional(), email: z.string().max(254) })).max(2000).optional(),
  createMissing: z.boolean().default(false),
}).refine((value) => Boolean(value.studentIds?.length || value.rows?.length), {
  message: 'Select at least one student or provide student rows',
});

export type CourseAdminEnrollmentInput = z.infer<typeof courseAdminEnrollmentSchema>;
