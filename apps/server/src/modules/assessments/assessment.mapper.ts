import type { AssessmentDto } from '@forge-loom/shared-types';
import type { Assessment } from '@prisma/client';

export function toAssessmentDto(assessment: Assessment): AssessmentDto {
  return {
    id: assessment.id,
    courseId: assessment.courseId,
    courseSessionId: assessment.courseSessionId,
    cohortId: assessment.cohortId,
    title: assessment.title,
    type: assessment.type,
    instructions: assessment.instructions,
    maxScore: assessment.maxScore,
    attachmentUrl: assessment.attachmentUrl,
    scheduledDate: assessment.scheduledDate.toISOString(),
    dueDate: assessment.dueDate ? assessment.dueDate.toISOString() : null,
  };
}
