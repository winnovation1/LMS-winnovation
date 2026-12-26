CREATE TYPE "TestPanelTestStatus" AS ENUM ('draft', 'published');
CREATE TYPE "TestPanelQuestionType" AS ENUM ('single_choice', 'multiple_choice', 'short_answer');

CREATE TABLE "TestPanelTest" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "instructions" TEXT,
    "durationMinutes" INTEGER NOT NULL DEFAULT 60,
    "status" "TestPanelTestStatus" NOT NULL DEFAULT 'draft',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TestPanelTest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TestPanelQuestion" (
    "id" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "type" "TestPanelQuestionType" NOT NULL,
    "options" JSONB,
    "correctAnswer" JSONB,
    "explanation" TEXT,
    "points" INTEGER NOT NULL DEFAULT 1,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TestPanelQuestion_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TestPanelTest_status_updatedAt_idx" ON "TestPanelTest"("status", "updatedAt");
CREATE INDEX "TestPanelTest_createdById_idx" ON "TestPanelTest"("createdById");
CREATE INDEX "TestPanelQuestion_testId_position_idx" ON "TestPanelQuestion"("testId", "position");

ALTER TABLE "TestPanelTest"
ADD CONSTRAINT "TestPanelTest_createdById_fkey"
FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TestPanelQuestion"
ADD CONSTRAINT "TestPanelQuestion_testId_fkey"
FOREIGN KEY ("testId") REFERENCES "TestPanelTest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
