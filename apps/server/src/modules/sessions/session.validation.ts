import { z } from 'zod';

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
    cancelReason: z.string().min(1).optional(),
    scheduledDate: z
      .string()
      .min(1)
      .refine((value) => !Number.isNaN(new Date(value).getTime()), 'Must be a valid date')
      .optional(),
    endsAt: z
      .string()
      .min(1)
      .refine((value) => !Number.isNaN(new Date(value).getTime()), 'Must be a valid date')
      .nullable()
      .optional(),
    meetingLink: z
      .string()
      .trim()
      .url('Enter a valid joining link')
      .nullable()
      .optional()
      .or(z.literal('').transform(() => null)),
  })
  .refine((val) => val.status !== 'cancelled' || Boolean(val.cancelReason), {
    message: 'cancelReason is required when cancelling a session',
    path: ['cancelReason'],
  })
  .refine(
    (val) =>
      val.status !== undefined ||
      val.scheduledDate !== undefined ||
      val.endsAt !== undefined ||
      val.meetingLink !== undefined,
    {
      message: 'Provide a session status, schedule or joining link to update',
    }
  )

export type MarkAttendanceInput = z.infer<typeof markAttendanceSchema>;
export type UpdateSessionInput = z.infer<typeof updateSessionSchema>;
