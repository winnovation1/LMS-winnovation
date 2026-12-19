CREATE TYPE "CohortStatus" AS ENUM ('active', 'archived');

ALTER TABLE "Cohort"
ADD COLUMN "status" "CohortStatus" NOT NULL DEFAULT 'active';
