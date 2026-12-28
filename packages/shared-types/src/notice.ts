export type NoticeCategory =
  | 'general_announcement'
  | 'academic_update'
  | 'important_information'
  | 'examination'
  | 'event'
  | 'holiday'
  | 'emergency_notice';

export type NoticePriority = 'normal' | 'important' | 'urgent';

export interface NoticeAttachmentDto {
  id: string;
  fileName: string;
  mimeType: string;
  bytes: number;
  downloadUrl: string;
}

export interface NoticeDto {
  id: string;
  title: string;
  description: string;
  collegeId: string;
  collegeName: string;
  category: NoticeCategory;
  priority: NoticePriority;
  status: 'published';
  publishedAt: string;
  publisher: { id: string; name: string };
  attachments: NoticeAttachmentDto[];
}

export interface NoticeCollegeDto {
  id: string;
  name: string;
}
