DO $$ BEGIN
  CREATE TYPE "MeetingPlatform" AS ENUM ('google_meet', 'zoom', 'microsoft_teams', 'other');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "CourseSession"
  ADD COLUMN IF NOT EXISTS "cohortId" TEXT,
  ADD COLUMN IF NOT EXISTS "topic" TEXT,
  ADD COLUMN IF NOT EXISTS "instructions" TEXT,
  ADD COLUMN IF NOT EXISTS "meetingPlatform" "MeetingPlatform";

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CourseSession_cohortId_fkey') THEN
    ALTER TABLE "CourseSession"
      ADD CONSTRAINT "CourseSession_cohortId_fkey"
      FOREIGN KEY ("cohortId") REFERENCES "Cohort"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "CourseSession_cohortId_scheduledDate_idx" ON "CourseSession"("cohortId", "scheduledDate");
CREATE INDEX IF NOT EXISTS "CourseSession_trainerId_scheduledDate_idx" ON "CourseSession"("trainerId", "scheduledDate");

CREATE TABLE IF NOT EXISTS "StudentInvitation" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StudentInvitation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "StudentInvitation_userId_key" ON "StudentInvitation"("userId");
CREATE UNIQUE INDEX IF NOT EXISTS "StudentInvitation_tokenHash_key" ON "StudentInvitation"("tokenHash");
CREATE INDEX IF NOT EXISTS "StudentInvitation_expiresAt_idx" ON "StudentInvitation"("expiresAt");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StudentInvitation_userId_fkey') THEN
    ALTER TABLE "StudentInvitation"
      ADD CONSTRAINT "StudentInvitation_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
