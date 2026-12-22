import { z } from 'zod';

export const updateUserStatusSchema = z.object({
  status: z.enum(['active', 'suspended']),
});

export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;

const MANAGED_ROLES = ['student', 'trainer', 'mentor', 'course_admin', 'college_admin'] as const;

export const peopleRoleQuerySchema = z.object({
  role: z.enum(MANAGED_ROLES),
});

export const createPersonSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(120),
  email: z.string().trim().email('Enter a valid email address'),
  role: z.enum(MANAGED_ROLES),
  collegeId: z.string().min(1).nullable().optional(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128).optional(),
  domain: z.string().max(120).optional(),
  skills: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  linkedIn: z.string().url('Enter a full LinkedIn URL').or(z.literal('')).optional(),
});

export const updatePersonSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  collegeId: z.string().min(1).optional(),
  domain: z.string().max(120).nullable().optional(),
  skills: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  linkedIn: z.string().url('Enter a full LinkedIn URL').or(z.literal('')).nullable().optional(),
});

export type CreatePersonInput = z.infer<typeof createPersonSchema>;
export type UpdatePersonInput = z.infer<typeof updatePersonSchema>;
