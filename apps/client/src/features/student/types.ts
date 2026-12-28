import type { MilestoneSubmissionDto, SprintStatus as RawSprintStatus } from '@forge-loom/shared-types';

export interface ScoreEventSummary {
  id: string;
  category: 'events' | 'project' | 'mentor' | 'team';
  points: number;
  reason: string;
  createdAt: string;
}

export interface StudentStats {
  coursesEnrolled: number;
  tasksCompleted: number;
  currentStreak: number;
  xpEarned: number;
  builderScore?: number;
  scoreBreakdown?: {
    events: number;
    project: number;
    mentor: number;
    team: number;
  };
  scoreWeights?: {
    events: number;
    project: number;
    mentor: number;
    team: number;
  };
  recentScoreEvents?: ScoreEventSummary[];
}

// pending_payment: checkout started but not paid — no access to lessons yet.
export type CourseStatus = 'in_progress' | 'completed' | 'upcoming' | 'pending_payment' | 'dropped';

export interface CourseSummary {
  id: string;
  name: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  status: CourseStatus;
  progressPercent: number;
  updatedLabel: string;
  accentClassName: string;
  lessonsCompleted?: number;
  totalLessons?: number;
  timeSpent?: string;
  iconType?: 'code' | 'palette' | 'layers' | 'pieChart' | string;
}

export interface UpcomingEvent {
  id: string;
  title: string;
  dateLabel: string;
  timeLabel: string;
  mode: string;
}

export interface MentorSummary {
  name: string;
  title: string;
  initials: string;
  /** The booking the mentor was taken from — messages are sent through it. null when the student has no booking yet. */
  bookingId: string | null;
  bookingTitle?: string;
}

export interface FeaturedEvent {
  tag: string;
  title: string;
  tagline: string;
  description: string;
  dateLabel: string;
  timeLabel: string;
  venue: string;
  participants: string;
}

export interface ActivityItem {
  id: string;
  title: string;
  subtitle: string;
  timeAgo: string;
}

export interface WeeklyProgress {
  totalPercent: number;
  changeLabel: string;
  points: number[];
  dayLabels: string[];
  /** Local calendar date (YYYY-MM-DD) of each point — the current Mon–Sun week. */
  dates?: string[];
}

export interface LearningStreak {
  days: number;
  weekPattern: boolean[];
}

export interface SprintTask {
  title: string;
  status: 'completed' | 'in_progress' | 'pending';
  dueDate: string;
  dueLabel: string;
}

export type SprintStatus = 'completed' | 'in_progress' | 'upcoming';

export interface Sprint {
  id: string;
  cycleNumber: number;
  title: string;
  phase: string;
  status: SprintStatus;
  rawStatus: RawSprintStatus;
  canSubmitMilestone: boolean;
  progressPercent: number;
  dateRangeLabel: string;
  tasks: SprintTask[];
  submissions: MilestoneSubmissionDto[];
  teamMembers: number;
}

export interface ProblemStatementDeliverable {
  title: string;
  done: boolean;
}

export type ProblemStatementTab = 'all' | 'mine' | 'shortlisted' | 'completed';

export interface ProblemStatement {
  id: string;
  title: string;
  description: string;
  overview: string;
  tags: string[];
  teamSize: number;
  durationLabel: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  status: 'Open' | 'Closed';
  featured: boolean;
  bookmarked: boolean;
  isMine: boolean;
  isShortlisted: boolean;
  isCompleted: boolean;
  hasExpressedInterest: boolean;
  deliverables: ProblemStatementDeliverable[];
  updatedLabel: string;
}

export type MentorSessionTab = 'upcoming' | 'past';

export interface MentorSession {
  id: string;
  title: string;
  mentorName: string;
  mentorTitle: string;
  mentorBio: string;
  dateLabel: string;
  dayLabel: string;
  monthLabel: string;
  timeLabel: string;
  scheduledAt?: string;
  mode: string;
  status: 'Upcoming' | 'Completed';
  agenda: string[];
  note: string;
  meetingLink: string;
}

export type EventStatus = 'upcoming' | 'ongoing' | 'completed';

export interface EventItem {
  id: string;
  title: string;
  dayLabel: string;
  monthLabel: string;
  timeLabel: string;
  location: string;
  status: EventStatus;
  description: string;
  whatToExpect: string[];
  participants: string;
  type?: string;
  featured?: boolean;
}

export type CalendarCategory = 'course' | 'mentorship' | 'workshop' | 'event' | 'personal';

export interface CalendarEntry {
  id: string;
  title: string;
  subtitle: string;
  timeLabel: string;
  location: string;
  date: string; // YYYY-MM-DD
  category?: CalendarCategory;
  categoryLabel?: string;
  notes?: string;
  joinUrl?: string;
}
