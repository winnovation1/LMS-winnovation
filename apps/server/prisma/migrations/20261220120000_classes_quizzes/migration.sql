ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'class_scheduled';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'class_updated';

ALTER TABLE "CourseSession"
ADD COLUMN IF NOT EXISTS "title" TEXT,
ADD COLUMN IF NOT EXISTS "description" TEXT,
ADD COLUMN IF NOT EXISTS "endsAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "meetingLink" TEXT;

ALTER TABLE "Assessment"
ADD COLUMN IF NOT EXISTS "courseSessionId" TEXT,
ADD COLUMN IF NOT EXISTS "topic" TEXT,
ADD COLUMN IF NOT EXISTS "quizQuestions" JSONB;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'Assessment_courseSessionId_fkey'
      AND conrelid = '"Assessment"'::regclass
  ) THEN
    ALTER TABLE "Assessment"
    ADD CONSTRAINT "Assessment_courseSessionId_fkey"
    FOREIGN KEY ("courseSessionId") REFERENCES "CourseSession"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "Assessment_courseSessionId_type_key"
ON "Assessment"("courseSessionId", "type");

ALTER TABLE "Notification"
ADD COLUMN IF NOT EXISTS "dedupeKey" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "Notification_dedupeKey_key"
ON "Notification"("dedupeKey");

ALTER TABLE "AssessmentSubmission"
ADD COLUMN IF NOT EXISTS "answers" JSONB;
