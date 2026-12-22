-- Notifications for trainer enrollment requests (College Admin panel).
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'enrollment_request';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'enrollment_decided';
