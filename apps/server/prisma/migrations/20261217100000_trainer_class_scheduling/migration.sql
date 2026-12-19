-- Add scheduling and joining details to trainer-managed classes.
ALTER TABLE "CourseSession"
  ADD COLUMN IF NOT EXISTS "endsAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "title" TEXT,
  ADD COLUMN IF NOT EXISTS "description" TEXT,
  ADD COLUMN IF NOT EXISTS "meetingLink" TEXT;

-- Notifications sent when a class is created or its schedule/details change.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'class_scheduled';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'class_updated';
