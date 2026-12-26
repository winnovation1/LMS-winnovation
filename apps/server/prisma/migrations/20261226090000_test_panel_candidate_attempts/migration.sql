CREATE TYPE "TestPanelAttemptStatus" AS ENUM ('in_progress', 'submitted', 'expired');

CREATE TABLE "TestPanelAttempt" (
  "id" TEXT NOT NULL,
  "assignmentId" TEXT NOT NULL,
  "testId" TEXT NOT NULL,
  "status" "TestPanelAttemptStatus" NOT NULL DEFAULT 'in_progress',
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deadlineAt" TIMESTAMP(3) NOT NULL,
  "submittedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TestPanelAttempt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TestPanelAnswer" (
  "id" TEXT NOT NULL,
  "attemptId" TEXT NOT NULL,
  "questionId" TEXT NOT NULL,
  "answer" JSONB NOT NULL,
  "savedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TestPanelAnswer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TestPanelAttempt_assignmentId_key" ON "TestPanelAttempt"("assignmentId");
CREATE INDEX "TestPanelAttempt_testId_status_idx" ON "TestPanelAttempt"("testId", "status");
CREATE INDEX "TestPanelAttempt_deadlineAt_status_idx" ON "TestPanelAttempt"("deadlineAt", "status");
CREATE UNIQUE INDEX "TestPanelAnswer_attemptId_questionId_key" ON "TestPanelAnswer"("attemptId", "questionId");
CREATE INDEX "TestPanelAnswer_questionId_idx" ON "TestPanelAnswer"("questionId");
ALTER TABLE "TestPanelAttempt" ADD CONSTRAINT "TestPanelAttempt_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "TestPanelAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TestPanelAttempt" ADD CONSTRAINT "TestPanelAttempt_testId_fkey" FOREIGN KEY ("testId") REFERENCES "TestPanelTest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TestPanelAnswer" ADD CONSTRAINT "TestPanelAnswer_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "TestPanelAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TestPanelAnswer" ADD CONSTRAINT "TestPanelAnswer_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "TestPanelQuestion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
