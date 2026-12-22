-- CreateEnum
CREATE TYPE "TrainerEnrollmentRequestStatus" AS ENUM ('pending', 'approved', 'rejected', 'paid');

-- CreateTable
CREATE TABLE "TrainerEnrollmentRequest" (
    "id" TEXT NOT NULL,
    "trainerId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "reviewerId" TEXT,
    "status" "TrainerEnrollmentRequestStatus" NOT NULL DEFAULT 'pending',
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrainerEnrollmentRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TrainerEnrollmentRequest_collegeId_status_requestedAt_idx"
ON "TrainerEnrollmentRequest"("collegeId", "status", "requestedAt");

CREATE INDEX "TrainerEnrollmentRequest_trainerId_requestedAt_idx"
ON "TrainerEnrollmentRequest"("trainerId", "requestedAt");

CREATE UNIQUE INDEX "TrainerEnrollmentRequest_studentId_courseId_key"
ON "TrainerEnrollmentRequest"("studentId", "courseId");

-- AddForeignKey
ALTER TABLE "TrainerEnrollmentRequest"
ADD CONSTRAINT "TrainerEnrollmentRequest_trainerId_fkey"
FOREIGN KEY ("trainerId") REFERENCES "User"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TrainerEnrollmentRequest"
ADD CONSTRAINT "TrainerEnrollmentRequest_studentId_fkey"
FOREIGN KEY ("studentId") REFERENCES "User"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TrainerEnrollmentRequest"
ADD CONSTRAINT "TrainerEnrollmentRequest_courseId_fkey"
FOREIGN KEY ("courseId") REFERENCES "Course"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TrainerEnrollmentRequest"
ADD CONSTRAINT "TrainerEnrollmentRequest_collegeId_fkey"
FOREIGN KEY ("collegeId") REFERENCES "College"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TrainerEnrollmentRequest"
ADD CONSTRAINT "TrainerEnrollmentRequest_reviewerId_fkey"
FOREIGN KEY ("reviewerId") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
