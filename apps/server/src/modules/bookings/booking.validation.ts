import { z } from 'zod';

export const createBookingSchema = z
  .object({
    counterpartEmail: z.string().email().optional(),
    counterpartEmails: z.array(z.string().email()).min(1).optional(),
    title: z.string().min(1),
    scheduledAt: z.string().min(1),
    durationMinutes: z.number().int().min(5).optional(),
    agenda: z.array(z.string()).optional(),
    meetingLink: z.string().optional(),
  })
  .refine((data) => Boolean(data.counterpartEmail) || Boolean(data.counterpartEmails?.length), {
    message: 'At least one student or counterpart email is required',
    path: ['counterpartEmails'],
  });

export const updateBookingSchema = z.object({
  status: z.enum(['upcoming', 'completed', 'cancelled']).optional(),
  note: z.string().optional(),
  agenda: z.array(z.string()).optional(),
  meetingLink: z.string().optional(),
  scheduledAt: z
    .string()
    .min(1)
    .refine((val) => !Number.isNaN(Date.parse(val)), 'Invalid scheduledAt date')
    .optional(),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type UpdateBookingInput = z.infer<typeof updateBookingSchema>;
