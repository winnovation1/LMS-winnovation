ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'notice_published';

CREATE TYPE "NoticeCategory" AS ENUM (
  'general_announcement',
  'academic_update',
  'important_information',
  'examination',
  'event',
  'holiday',
  'emergency_notice'
);

CREATE TYPE "NoticePriority" AS ENUM ('normal', 'important', 'urgent');

CREATE TABLE "Notice" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "category" "NoticeCategory" NOT NULL,
  "priority" "NoticePriority" NOT NULL DEFAULT 'normal',
  "collegeId" TEXT NOT NULL,
  "publisherId" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Notice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "NoticeAttachment" (
  "id" TEXT NOT NULL,
  "noticeId" TEXT NOT NULL,
  "publicId" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "bytes" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NoticeAttachment_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Notification" ADD COLUMN "noticeId" TEXT;

CREATE UNIQUE INDEX "Notice_publisherId_idempotencyKey_key" ON "Notice"("publisherId", "idempotencyKey");
CREATE INDEX "Notice_collegeId_publishedAt_idx" ON "Notice"("collegeId", "publishedAt" DESC);
CREATE INDEX "Notice_publisherId_publishedAt_idx" ON "Notice"("publisherId", "publishedAt" DESC);
CREATE UNIQUE INDEX "NoticeAttachment_publicId_key" ON "NoticeAttachment"("publicId");
CREATE INDEX "NoticeAttachment_noticeId_idx" ON "NoticeAttachment"("noticeId");
CREATE UNIQUE INDEX "Notification_noticeId_userId_key" ON "Notification"("noticeId", "userId");

ALTER TABLE "Notice" ADD CONSTRAINT "Notice_collegeId_fkey"
  FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_publisherId_fkey"
  FOREIGN KEY ("publisherId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "NoticeAttachment" ADD CONSTRAINT "NoticeAttachment_noticeId_fkey"
  FOREIGN KEY ("noticeId") REFERENCES "Notice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_noticeId_fkey"
  FOREIGN KEY ("noticeId") REFERENCES "Notice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
