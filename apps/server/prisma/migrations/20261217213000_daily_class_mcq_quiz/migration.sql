-- Link one existing assessment to a scheduled class and store its MCQ content
-- and each student's selected options without changing existing assessments.
ALTER TABLE "Assessment"
ADD COLUMN "courseSessionId" TEXT;

CREATE UNIQUE INDEX "Assessment_courseSessionId_key"
ON "Assessment"("courseSessionId");

ALTER TABLE "Assessment"
ADD CONSTRAINT "Assessment_courseSessionId_fkey"
FOREIGN KEY ("courseSessionId") REFERENCES "CourseSession"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "AssessmentQuestion" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "prompt" TEXT NOT NULL,
    "options" TEXT[] NOT NULL,
    "correctOption" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssessmentQuestion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AssessmentQuestion_position_check" CHECK ("position" BETWEEN 1 AND 5),
    CONSTRAINT "AssessmentQuestion_options_check" CHECK (cardinality("options") = 4),
    CONSTRAINT "AssessmentQuestion_correctOption_check" CHECK ("correctOption" BETWEEN 0 AND 3)
);

CREATE UNIQUE INDEX "AssessmentQuestion_assessmentId_position_key"
ON "AssessmentQuestion"("assessmentId", "position");

ALTER TABLE "AssessmentQuestion"
ADD CONSTRAINT "AssessmentQuestion_assessmentId_fkey"
FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AssessmentSubmission"
ADD COLUMN "answers" JSONB;
