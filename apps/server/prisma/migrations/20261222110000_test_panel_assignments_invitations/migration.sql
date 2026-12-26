-- Candidate invitations are stored independently from LMS User accounts.
-- A candidate's email link is a high-entropy, single-purpose invitation token.
CREATE TYPE "TestPanelInvitationStatus" AS ENUM ('invited', 'accepted', 'expired', 'revoked');
CREATE TYPE "TestPanelEmailStatus" AS ENUM ('pending', 'sent', 'failed');

CREATE TABLE "TestPanelAssignment" (
    "id" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "candidateName" TEXT NOT NULL,
    "candidateEmail" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "status" "TestPanelInvitationStatus" NOT NULL DEFAULT 'invited',
    "emailStatus" "TestPanelEmailStatus" NOT NULL DEFAULT 'pending',
    "sentAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "lastEmailError" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TestPanelAssignment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TestPanelAssignment_tokenHash_key" ON "TestPanelAssignment"("tokenHash");
CREATE UNIQUE INDEX "TestPanelAssignment_testId_candidateEmail_key" ON "TestPanelAssignment"("testId", "candidateEmail");
CREATE INDEX "TestPanelAssignment_status_expiresAt_idx" ON "TestPanelAssignment"("status", "expiresAt");
CREATE INDEX "TestPanelAssignment_candidateEmail_createdAt_idx" ON "TestPanelAssignment"("candidateEmail", "createdAt");
CREATE INDEX "TestPanelAssignment_createdById_createdAt_idx" ON "TestPanelAssignment"("createdById", "createdAt");

ALTER TABLE "TestPanelAssignment"
ADD CONSTRAINT "TestPanelAssignment_testId_fkey"
FOREIGN KEY ("testId") REFERENCES "TestPanelTest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TestPanelAssignment"
ADD CONSTRAINT "TestPanelAssignment_createdById_fkey"
FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
