export type NotificationType =
  | 'booking_created'
  | 'booking_cancelled'
  | 'milestone_reviewed'
  | 'investor_access_granted'
  | 'session_cancelled'
  | 'class_scheduled'
  | 'class_updated'
  | 'certificate_issued'
  | 'hr_message'
  | 'batch_assigned'
  | 'resource_shared'
  | 'assessment_graded'
  | 'enrollment_request'
  | 'enrollment_decided'
  | 'notice_published';

export interface NotificationDto {
  id: string;
  type: NotificationType;
  title: string;
  body?: string;
  read: boolean;
  createdAt: string;
  noticeId?: string;
}
