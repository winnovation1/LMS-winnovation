import { describe, expect, it } from 'vitest';
import { createAssessmentSchema, submitSchema } from './assessment.validation.js';
import { scoreQuiz } from './quizScoring.js';

const questions = Array.from({ length: 5 }, (_, index) => ({
  prompt: `Question ${index + 1}`,
  options: ['A', 'B', 'C', 'D'],
  correctOption: index % 4,
}));

describe('five-question quizzes', () => {
  it('requires exactly five complete questions when publishing a quiz', () => {
    const base = {
      title: 'Day one quiz',
      type: 'quiz',
      scheduledDate: '2026-12-20T10:00:00.000Z',
      quizQuestions: questions,
    };

    expect(createAssessmentSchema.safeParse(base).success).toBe(true);
    expect(
      createAssessmentSchema.safeParse({ ...base, quizQuestions: questions.slice(0, 4) }).success
    ).toBe(false);
  });

  it('requires assignments to identify the class and topic they belong to', () => {
    const base = {
      title: 'Day one assignment',
      type: 'assignment',
      scheduledDate: '2026-12-20T10:00:00.000Z',
    };
    expect(createAssessmentSchema.safeParse(base).success).toBe(false);
    expect(
      createAssessmentSchema.safeParse({ ...base, sessionId: 'session-1', topic: 'Data cleaning' }).success
    ).toBe(true);
  });

  it('requires five valid answers before accepting a quiz attempt', () => {
    expect(submitSchema.safeParse({ quizAnswers: [0, 1, 2, 3, 0] }).success).toBe(true);
    expect(submitSchema.safeParse({ quizAnswers: [0, 1, 2] }).success).toBe(false);
    expect(submitSchema.safeParse({ quizAnswers: [0, 1, 2, 3, 4] }).success).toBe(false);
  });

  it('scores five answers against the trainer answer key and assessment max score', () => {
    expect(scoreQuiz(questions, [0, 1, 2, 3, 0], 100)).toBe(100);
    expect(scoreQuiz(questions, [1, 2, 3, 0, 1], 100)).toBe(0);
    expect(scoreQuiz(questions, [0, 1, 0, 0, 0], 50)).toBe(30);
  });
});
