import type { CourseDeliveryMode } from './course.js';

export type EnrollmentStatus = 'pending_payment' | 'active' | 'completed' | 'refunded';

// A slim course projection embedded in an enrollment — enough for a
// dashboard/checkout card, not the full CourseDto (no syllabus, no admin-only
// fields). If a course detail page needs more later, fetch it separately.
export interface EnrollmentCourseSummaryDto {
  id: string;
  title: string;
  deliveryMode: CourseDeliveryMode;
  durationHours: number;
  durationDays: number;
  price: number;
  currency: string;
  timeSpent?: string;
}

export interface EnrollmentDto {
  id: string;
  courseId: string;
  course: EnrollmentCourseSummaryDto;
  status: EnrollmentStatus;
  paymentRef: string | null;
  paymentAmount: number;
  enrolledAt: string;
  completedAt: string | null;
}

// key_id is intentionally public — Razorpay's own Checkout.js is designed to
// receive it client-side. key_secret never leaves the server.
export interface RazorpayCheckoutDto {
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
}

/** POST /api/enrollments */
export interface CreateEnrollmentResponseDto {
  enrollment: EnrollmentDto;
  /**
   * Checkout details for a paid course (enrollment is pending_payment until
   * verify-payment succeeds). null for a free course: the enrollment is
   * already active and there is nothing to pay.
   */
  razorpay: RazorpayCheckoutDto | null;
}
