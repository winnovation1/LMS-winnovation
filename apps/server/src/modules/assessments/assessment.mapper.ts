import type { AssessmentDto } from '@forge-loom/shared-types';
import type { Assessment, Prisma } from '@prisma/client';

function quizQuestions(value: Prisma.JsonValue | null, includeAnswers: boolean) {
  if (!Array.isArray(value)) return null;
  const parsed = value.flatMap((item) => {
    if (!item || Array.isArray(item) || typeof item !== 'object') return [];
    const prompt = item.prompt;
    const options = item.options;
    const correctOption = item.correctOption;
    const stringOptions = Array.isArray(options)
      ? options.filter((option): option is string => typeof option === 'string')
      : [];
    if (
      typeof prompt !== 'string' ||
      stringOptions.length !== 4 ||
      typeof correctOption !== 'number' ||
      !Number.isInteger(correctOption) ||
      correctOption < 0 ||
      correctOption > 3
    ) return [];
    return [{
      prompt,
      options: stringOptions,
      ...(includeAnswers ? { correctOption } : {}),
    }];
  });
  return parsed.length === value.length ? parsed : null;
}

export function toAssessmentDto(assessment: Assessment, includeAnswers = false): AssessmentDto {
  return {
    id: assessment.id,
    courseId: assessment.courseId,
    courseSessionId: assessment.courseSessionId,
    cohortId: assessment.cohortId,
    sessionId: assessment.courseSessionId,
    topic: assessment.topic,
    title: assessment.title,
    type: assessment.type,
    instructions: assessment.instructions,
    maxScore: assessment.maxScore,
    attachmentUrl: assessment.attachmentUrl,
    quizQuestions: quizQuestions(assessment.quizQuestions, includeAnswers),
    scheduledDate: assessment.scheduledDate.toISOString(),
    dueDate: assessment.dueDate ? assessment.dueDate.toISOString() : null,
  };
}
