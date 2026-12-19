-- A scheduled class can have one assessment of each type (for example,
-- the existing daily quiz and a written class assignment).
DROP INDEX IF EXISTS "Assessment_courseSessionId_key";

CREATE UNIQUE INDEX "Assessment_courseSessionId_type_key"
ON "Assessment"("courseSessionId", "type");
