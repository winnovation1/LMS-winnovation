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
  }, 'Meeting link must be a valid http:// or https:// URL');

const isoDateStringSchema = z
  .string()
  .min(1)
  .refine((val) => !Number.isNaN(Date.parse(val)), 'Invalid scheduledAt date');

export const createBookingSchema = z
  .object({
    counterpartEmail: z.string().trim().email('Enter a valid email address').optional(),
    counterpartEmails: z.array(z.string().trim().email('Enter valid email addresses')).min(1).optional(),
    title: z.string().trim().min(1, 'Session title is required'),
    scheduledAt: isoDateStringSchema,
    durationMinutes: z.number().int().min(5).optional(),
    agenda: z.array(z.string().trim().min(1)).optional(),
    meetingLink: httpUrlSchema.optional(),
  })
  .refine((data) => Boolean(data.counterpartEmail) || Boolean(data.counterpartEmails?.length), {
    message: 'At least one student or counterpart email is required',
    path: ['counterpartEmails'],
  });

export const updateBookingSchema = z.object({
  status: z.enum(['upcoming', 'completed', 'cancelled']).optional(),
  note: z.string().optional(),
  agenda: z.array(z.string().trim().min(1)).optional(),
  meetingLink: httpUrlSchema.optional(),
  scheduledAt: isoDateStringSchema.optional(),
});

export const sendBookingMessageSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Please enter a message for your mentor')
    .max(1000, 'Message must be at most 1000 characters'),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type UpdateBookingInput = z.infer<typeof updateBookingSchema>;
export type SendBookingMessageInput = z.infer<typeof sendBookingMessageSchema>;
