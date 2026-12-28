import { z } from 'zod';

const questionTypes = ['single_choice', 'multiple_choice', 'short_answer'] as const;

export const createTestSchema = z.object({
  title: z.string().trim().min(3, 'Enter a test title').max(160),
  description: z.string().trim().max(1000).optional().default(''),
  instructions: z.string().trim().max(5000).optional().default(''),
  durationMinutes: z.number().int().min(1).max(600).default(60),
});

export const updateTestSchema = z.object({
  title: z.string().trim().min(3, 'Enter a test title').max(160).optional(),
  description: z.string().trim().max(1000).optional(),
  instructions: z.string().trim().max(5000).optional(),
  durationMinutes: z.number().int().min(1).max(600).optional(),
});

export const questionSchema = z
  .object({
    prompt: z.string().trim().min(5, 'Question must contain at least 5 characters').max(5000),
    type: z.enum(questionTypes),
    options: z.array(z.string().trim().min(1).max(500)).max(8).optional(),
    correctAnswer: z.union([z.string().trim().min(1), z.array(z.string().trim().min(1))]).optional(),
    explanation: z.string().trim().max(2000).optional().default(''),
    points: z.number().int().min(1).max(1000).default(1),
    position: z.number().int().min(0).optional(),
    mediaUrls: z.array(z.string().url()).max(8).optional().default([]),
  })
  .superRefine((value, context) => {
    if (value.type === 'single_choice' || value.type === 'multiple_choice') {
      const options = value.options ?? [];
      if (options.length < 2) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: ['options'], message: 'Add at least two options' });
      }
      if (new Set(options).size !== options.length) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: ['options'], message: 'Options must be unique' });
      }
      // Answer keys may be omitted during import. They are required at publish time,
      // after the author has reviewed the answer key separately.
      if (value.correctAnswer !== undefined && value.type === 'single_choice') {
        if (typeof value.correctAnswer !== 'string' || !options.includes(value.correctAnswer)) {
          context.addIssue({ code: z.ZodIssueCode.custom, path: ['correctAnswer'], message: 'Choose one correct option or leave the answer key blank until review' });
        }
      } else if (value.correctAnswer !== undefined && value.type === 'multiple_choice') {
        if (!Array.isArray(value.correctAnswer) || value.correctAnswer.length < 1 || value.correctAnswer.some((answer) => !options.includes(answer))) {
          context.addIssue({ code: z.ZodIssueCode.custom, path: ['correctAnswer'], message: 'Choose valid correct options or leave the answer key blank until review' });
        }
      }
    }
    if (value.type === 'short_answer' && Array.isArray(value.correctAnswer)) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['correctAnswer'], message: 'Short answer key must be a single text value' });
    }
  });

export type CreateTestInput = z.infer<typeof createTestSchema>;
export type UpdateTestInput = z.infer<typeof updateTestSchema>;
export const bulkQuestionSchema = z.object({ questions: z.array(questionSchema).min(1).max(200) });

export type QuestionInput = z.infer<typeof questionSchema>;

export const generateQuestionsSchema = z.object({
  topic: z.string().trim().min(5, 'Enter a topic or reference question').max(1000),
  count: z.number().int().min(1).max(20),
  type: z.enum(questionTypes),
});

export type GenerateQuestionsInput = z.infer<typeof generateQuestionsSchema>;
export const createInvitationSchema = z.object({
  testId: z.string().trim().min(1),
  candidateName: z.string().trim().min(2, 'Enter the candidate name').max(100),
  candidateEmail: z.string().trim().email('Enter a valid candidate email').max(254),
  expiresInDays: z.number().int().min(1).max(30).optional(),
});

export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;


export const publicAttemptAnswerSchema = z.object({ answer: z.union([z.string().max(10000), z.array(z.string().max(500)).max(100)]) });
export const createInternalAssignmentSchema = z.object({
  testId: z.string().trim().min(1, 'Select a test'),
  cohortId: z.string().trim().min(1, 'Select a batch'),
});

export type CreateInternalAssignmentInput =
  z.infer<typeof createInternalAssignmentSchema>;