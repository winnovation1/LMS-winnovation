import { z } from 'zod';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import { questionSchema, type GenerateQuestionsInput, type QuestionInput } from './testPanel.validation.js';

const generatedPayloadSchema = z.object({
  questions: z.array(z.object({
    prompt: z.string().trim().min(5).max(5000),
    options: z.array(z.string().trim().min(1).max(500)).max(8),
    correctAnswers: z.array(z.string().trim().min(1).max(500)).max(8),
    explanation: z.string().trim().max(2000),
    points: z.number().int().min(1).max(1000),
  })).max(20),
});

type GeminiResponse = {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  error?: { message?: string };
};

const generatedQuestionJsonSchema = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        properties: {
          prompt: { type: 'string' },
          options: { type: 'array', items: { type: 'string' } },
          correctAnswers: { type: 'array', items: { type: 'string' } },
          explanation: { type: 'string' },
          points: { type: 'integer' },
        },
        required: ['prompt', 'options', 'correctAnswers', 'explanation', 'points'],
      },
    },
  },
  required: ['questions'],
};

function buildPrompt(input: GenerateQuestionsInput): string {
  const typeInstructions = {
    single_choice: 'Create single-choice MCQs. Each question must have exactly four distinct options and exactly one correct answer.',
    multiple_choice: 'Create multiple-choice questions. Each question must have four distinct options and one or more correct answers. At least one option must be incorrect.',
    short_answer: 'Create short-answer questions. Use an empty options array and provide one concise expected answer.',
  }[input.type];

  return [
    'You are an experienced assessment designer creating an industry-readiness test for adult learners.',
    'Generate original, clear, unambiguous assessment questions based on the trainer-provided topic.',
    `Topic, keyword, or reference question: ${input.topic}`,
    `Generate exactly ${input.count} questions.`,
    `Question format: ${input.type}. ${typeInstructions}`,
    'For every question, provide a correct answer key, a concise explanation, and points set to 1.',
    'Do not invent ambiguous facts, do not repeat questions, avoid trick wording, and keep the questions directly relevant to the supplied topic.',
    'Return only JSON matching the supplied response schema. Do not include markdown fences or any text outside the JSON.',
  ].join('\n\n');
}

export async function generateQuestionsWithAI(testId: string, input: GenerateQuestionsInput): Promise<QuestionInput[]> {
  const test = await prisma.testPanelTest.findUnique({ where: { id: testId }, select: { id: true, status: true } });
  if (!test) throw new ApiError(404, 'Test not found');
  if (test.status !== 'draft') throw new ApiError(409, 'Unpublish this test before generating or changing questions');

  if (!env.gemini.apiKey) {
    throw new ApiError(503, 'AI question generation is not configured. Add GEMINI_API_KEY to apps/server/.env.local and restart the backend.');
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.gemini.model)}:generateContent`;
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.gemini.apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: buildPrompt(input) }] }],
        generationConfig: {
          temperature: 0.25,
          responseMimeType: 'application/json',
          responseJsonSchema: {
            ...generatedQuestionJsonSchema,
            properties: {
              questions: {
                ...generatedQuestionJsonSchema.properties.questions,
                minItems: input.count,
                maxItems: input.count,
              },
            },
          },
          maxOutputTokens: Math.min(8192, 900 + input.count * 420),
        },
      }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new ApiError(504, 'The AI question generator took too long. Please try again with fewer questions.');
    }
    throw new ApiError(502, 'Could not connect to the AI question-generation service. Please try again.');
  }

  const body = await response.json().catch(() => ({})) as GeminiResponse;
  if (!response.ok) {
    const providerMessage = body.error?.message?.slice(0, 500);
    if (response.status === 429) throw new ApiError(429, 'The AI provider quota or rate limit was reached. Try again later.');
    if (response.status === 401 || response.status === 403) throw new ApiError(502, 'The AI provider rejected the API key. Check GEMINI_API_KEY and its permissions.');
    throw new ApiError(502, providerMessage ? `AI question generation failed: ${providerMessage}` : `AI question generation failed with status ${response.status}.`);
  }

  const text = body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('').trim();
  if (!text) throw new ApiError(502, 'The AI provider returned an empty response. Please try again.');

  let decoded: unknown;
  try {
    const normalized = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    decoded = JSON.parse(normalized);
  } catch {
    throw new ApiError(502, 'The AI provider returned an invalid question format. Please generate the questions again.');
  }

  const parsed = generatedPayloadSchema.safeParse(decoded);
  if (!parsed.success) {
    throw new ApiError(502, 'The AI provider returned questions that did not match the required format. Please try again.');
  }
  if (parsed.data.questions.length !== input.count) {
    throw new ApiError(502, `The AI provider returned ${parsed.data.questions.length} questions instead of ${input.count}. Please try again.`);
  }

  try {
    return parsed.data.questions.map((generated) => {
      const correctAnswer = input.type === 'multiple_choice'
        ? generated.correctAnswers
        : generated.correctAnswers[0] ?? '';
      const question: QuestionInput = {
        prompt: generated.prompt,
        type: input.type,
        ...(input.type !== 'short_answer' ? { options: generated.options } : {}),
        correctAnswer,
        explanation: generated.explanation,
        points: generated.points,
        mediaUrls: [],
      };
      return questionSchema.parse(question);
    });
  } catch {
    throw new ApiError(502, 'Some AI-generated questions had invalid options or answer keys. Please generate them again or use the review editor.');
  }
}
