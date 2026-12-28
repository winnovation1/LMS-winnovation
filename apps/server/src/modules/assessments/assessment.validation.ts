import { z } from 'zod';
import type { ClassQuizQuestionInput } from '@forge-loom/shared-types';

const isoDate = z
  .string()
  .min(1)
  .refine((v) => !Number.isNaN(new Date(v).getTime()), 'Must be a valid date');

const optionalUrl = z
  .string()
  .trim()
  .url('Enter a full link starting with https://')
  .nullable()
  .optional()
  .or(z.literal('').transform(() => null));

const quizQuestionSchema = z.object({
  prompt: z.string().trim().min(1).max(500),
  options: z.array(z.string().trim().min(1).max(240)).length(4),
  correctOption: z.number().int().min(0).max(3),
});

const classQuizQuestionSchema: z.ZodType<ClassQuizQuestionInput> = z.object({
  prompt: z.string().trim().min(1).max(1000),
  options: z.tuple([
    z.string().trim().min(1).max(500),
    z.string().trim().min(1).max(500),
    z.string().trim().min(1).max(500),
    z.string().trim().min(1).max(500),
  ]),
  correctOption: z.number().int().min(0).max(3),
});

export const createClassQuizSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  instructions: z.string().trim().max(5000).nullable().optional(),
  questions: z.array(classQuizQuestionSchema).length(5),
});

export const createAssessmentSchema = z
  .object({
    title: z.string().trim().min(2, 'Title is required').max(160),
    type: z.enum(['quiz', 'exam', 'assignment']),
    scheduledDate: isoDate,
    dueDate: isoDate.nullable().optional(),
    instructions: z.string().trim().max(5000).nullable().optional(),
    maxScore: z.number().int().min(1).max(1000).default(100),
    attachmentUrl: optionalUrl,
    cohortId: z.string().min(1).nullable().optional(),
    sessionId: z.string().min(1).nullable().optional(),
    /** Written work published for a class that has ended (PDF question paper). */
    courseSessionId: z.string().min(1).nullable().optional(),
    topic: z.string().trim().max(160).nullable().optional(),
    quizQuestions: z.array(quizQuestionSchema).length(5).nullable().optional(),
  })
  .refine((value) => value.type !== 'quiz' || value.quizQuestions?.length === 5, {
    message: 'A quiz must contain exactly five questions',
    path: ['quizQuestions'],
  })
  .refine(
    (value) =>
      value.type !== 'assignment' ||
      Boolean(value.courseSessionId) ||
      Boolean(value.sessionId && value.topic?.trim()),
    {
      message: 'Assignments must be linked to a class/session and topic',
      path: ['sessionId'],
    }
  );

export const updateAssessmentSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  type: z.enum(['quiz', 'exam', 'assignment']).optional(),
  scheduledDate: isoDate.optional(),
  dueDate: isoDate.nullable().optional(),
  instructions: z.string().trim().max(5000).nullable().optional(),
  maxScore: z.number().int().min(1).max(1000).optional(),
  attachmentUrl: optionalUrl,
  sessionId: z.string().min(1).nullable().optional(),
  topic: z.string().trim().max(160).nullable().optional(),
  quizQuestions: z.array(quizQuestionSchema).length(5).nullable().optional(),
});

export const submitSchema = z
  .object({
    responseUrl: optionalUrl,
    notes: z.string().trim().max(5000).nullable().optional(),
    /** `quizAnswers` and `answers` are the same thing; older screens send the former. */
    quizAnswers: z.array(z.number().int().min(0).max(3)).length(5).optional(),
    answers: z.array(z.number().int().min(0).max(3)).length(5).optional(),
  })
  .refine((v) => Boolean(v.answers || v.quizAnswers || v.responseUrl || v.notes), {
    message: 'Submit all quiz answers, or add a link/file or written answer',
    path: ['responseUrl'],
  });

export const gradeSchema = z.object({
  score: z.number().int().min(0),
  feedback: z.string().trim().max(5000).nullable().optional(),
});

export type CreateAssessmentInput = z.infer<typeof createAssessmentSchema>;
export type CreateClassQuizInput = z.infer<typeof createClassQuizSchema>;
export type UpdateAssessmentInput = z.infer<typeof updateAssessmentSchema>;
export type SubmitInput = z.infer<typeof submitSchema>;
export type GradeInput = z.infer<typeof gradeSchema>;
