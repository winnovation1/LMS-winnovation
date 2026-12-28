import { z } from 'zod';

const isoDate = z
  .string()
  .min(1)
  .refine((value) => !Number.isNaN(new Date(value).getTime()), 'Must be a valid date');

const optionalUrl = z
  .string()
  .trim()
  .url('Enter a full link starting with https://')
  .refine((value) => /^https?:\/\//i.test(value), 'Meeting links must use http:// or https://')
  .nullable()
  .optional()
  .or(z.literal('').transform(() => null));

const classDescription = z.string().trim().max(2000).nullable().optional();

export const createSessionSchema = z
  .object({
    title: z.string().trim().min(2, 'Class title is required').max(160),
    scheduledDate: isoDate,
    endsAt: isoDate,
    mode: z.enum(['offline', 'live_online']),
    meetingLink: optionalUrl,
    description: classDescription,
    topic: z.string().trim().max(160).nullable().optional(),
    instructions: z.string().trim().max(2000).nullable().optional(),
    cohortId: z.string().min(1).nullable().optional(),
    trainerId: z.string().min(1).nullable().optional(),
    meetingPlatform: z.enum(['google_meet', 'zoom', 'microsoft_teams', 'other']).nullable().optional(),
  })
  .refine(
    (value) =>
      !value.endsAt ||
      new Date(value.endsAt).getTime() > new Date(value.scheduledDate).getTime(),
    {
      message: 'Class end time must be after its start time',
      path: ['endsAt'],
    }
  )
  .refine((value) => value.mode !== 'live_online' || Boolean(value.meetingLink), {
    message: 'A meeting link is required for an online class',
    path: ['meetingLink'],
  });

export const markAttendanceSchema = z.object({
  records: z
    .array(
      z.object({
        studentId: z.string().min(1),
        status: z.enum(['present', 'absent', 'excused']),
      })
    )
    .min(1),
});

export const updateSessionSchema = z
  .object({
    status: z.enum(['completed', 'cancelled']).optional(),
    cancelReason: z.string().trim().min(1).max(500).optional(),
    title: z.string().trim().min(2).max(160).optional(),
    scheduledDate: isoDate.optional(),
    endsAt: isoDate.nullable().optional(),
    mode: z.enum(['offline', 'live_online']).optional(),
    meetingLink: optionalUrl,
    description: classDescription,
    topic: z.string().trim().max(160).nullable().optional(),
    instructions: z.string().trim().max(2000).nullable().optional(),
    cohortId: z.string().min(1).nullable().optional(),
    trainerId: z.string().min(1).nullable().optional(),
    meetingPlatform: z.enum(['google_meet', 'zoom', 'microsoft_teams', 'other']).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Provide at least one class field to update',
  })
  .refine((value) => value.status !== 'cancelled' || Boolean(value.cancelReason), {
    message: 'cancelReason is required when cancelling a session',
    path: ['cancelReason'],
  })
  .refine(
    (value) =>
      !value.scheduledDate ||
      !value.endsAt ||
      new Date(value.endsAt).getTime() > new Date(value.scheduledDate).getTime(),
    {
      message: 'Class end time must be after its start time',
      path: ['endsAt'],
    }
  )
  .refine(
    (value) => value.mode !== 'live_online' || Boolean(value.meetingLink),
    {
      message: 'Provide a meeting link when changing the class to online',
      path: ['meetingLink'],
    }
  );

export type CreateSessionInput = z.infer<typeof createSessionSchema>;
export type MarkAttendanceInput = z.infer<typeof markAttendanceSchema>;
export type UpdateSessionInput = z.infer<typeof updateSessionSchema>;
