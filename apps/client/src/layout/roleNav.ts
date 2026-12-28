import {
  Home,
  Presentation,
  Mic,
  Briefcase,
  HeartHandshake,
  Landmark,
  UsersRound,
  Newspaper,
  UserRound,
  ShieldCheck,
  BookOpen,
  Calendar,
  TrendingUp,
  Castle,
  UserRound as MentorIcon,
  PartyPopper,
  Layers,
  CalendarClock,
  Search,
  Award,
  LayoutDashboard,
  Trophy,
  GraduationCap,
  UserRoundCheck,
  PenTool,
  ClipboardCheck,
  ClipboardList,
  CalendarCheck,
  UserPlus,
  FolderOpen,
  Megaphone,
  type LucideIcon,
} from 'lucide-react';
import { Role } from '@forge-loom/shared-types';
import { ROLE_HOME_PATH } from '../auth/roleHome';

export interface NavItem {
  label: string;
  path: string;
  icon: LucideIcon;
  end?: boolean;
}

// Phase A shipped one nav item per role; Phase B fleshes out Student's full
// section list as its real routes land. Phase C/D do the same for the rest.
export const ROLE_NAV: Record<Role, NavItem[]> = {
  [Role.Student]: [
    { label: 'Home', path: '/student', icon: Home, end: true },
    { label: 'Courses', path: '/student/courses', icon: BookOpen },
    { label: 'My Batches', path: '/student/batches', icon: Layers, end: true },
    { label: 'Assignments', path: '/student/assignments', icon: ClipboardCheck, end: true },
    { label: 'Browse Catalog', path: '/student/catalog', icon: Search, end: true },
    { label: 'Calendar', path: '/student/calendar', icon: Calendar, end: true },
    { label: 'Tracker', path: '/student/tracker', icon: TrendingUp, end: true },
    { label: 'Citadel', path: '/student/citadel', icon: Castle },
    { label: 'Mentor', path: '/student/mentor', icon: MentorIcon, end: true },
    { label: 'Certifications', path: '/student/certifications', icon: Award, end: true },
    { label: 'Events', path: '/student/events', icon: PartyPopper, end: true },
    { label: 'Notices', path: '/student/notices', icon: Megaphone },
  ],
  [Role.Mentor]: [
    { label: 'Dashboard', path: '/mentor', icon: Home, end: true },
    { label: 'Students & Rankings', path: '/mentor/rankings', icon: Trophy, end: true },
    { label: 'Teams', path: '/mentor/teams', icon: UsersRound, end: true },
    { label: 'Batches', path: '/mentor/batches', icon: Layers, end: true },
    { label: 'Sessions', path: '/mentor/sessions', icon: CalendarClock, end: true },
  ],
  [Role.Trainer]: [
    { label: 'Dashboard', path: ROLE_HOME_PATH[Role.Trainer], icon: LayoutDashboard, end: true },
    { label: 'Batches', path: '/trainer/batches', icon: Layers },
    { label: 'Courses & Content', path: '/trainer/courses', icon: BookOpen },
    { label: 'Classes & Attendance', path: '/trainer/sessions', icon: CalendarCheck },
    { label: 'Assessments', path: '/trainer/assessments', icon: ClipboardCheck },
    { label: 'Teams', path: '/trainer/teams', icon: UsersRound },
    { label: 'Notices & Announcements', path: '/trainer/notices', icon: Megaphone },
  ],
  [Role.Speaker]: [{ label: 'Sessions', path: ROLE_HOME_PATH[Role.Speaker], icon: Mic }],
  [Role.Hr]: [
    { label: 'Dashboard', path: ROLE_HOME_PATH[Role.Hr], icon: Briefcase },
    { label: 'Talent Pool', path: '/hr/talent-pool', icon: Search },
  ],
  [Role.Sponsor]: [
    { label: 'Dashboard', path: ROLE_HOME_PATH[Role.Sponsor], icon: HeartHandshake },
  ],
  [Role.CollegeAdmin]: [
    { label: 'Dashboard', path: ROLE_HOME_PATH[Role.CollegeAdmin], icon: Landmark, end: true },
    { label: 'Students', path: '/college/students', icon: GraduationCap },
    { label: 'Batches', path: '/college/batches', icon: Layers },
    { label: 'Courses', path: '/college/courses', icon: BookOpen },
    { label: 'Trainers & Mentors', path: '/college/faculty', icon: UserRoundCheck },
    { label: 'Enrollment Requests', path: '/college/requests', icon: ClipboardList },
    { label: 'Assignments', path: '/college/assignments', icon: ClipboardCheck },
    { label: 'Attendance', path: '/college/attendance', icon: CalendarCheck },
    { label: 'Progress Reports', path: '/college/progress', icon: TrendingUp },
    { label: 'Certificates', path: '/college/certificates', icon: Award },
    { label: 'Teams', path: '/college/teams', icon: UsersRound },
    { label: 'Events', path: '/college/events', icon: PartyPopper },
    { label: 'Notices', path: '/college/notices', icon: Megaphone },
  ],
  [Role.CommunityLeader]: [
    { label: 'Dashboard', path: ROLE_HOME_PATH[Role.CommunityLeader], icon: UsersRound },
  ],
  [Role.MediaPartner]: [
    { label: 'Dashboard', path: ROLE_HOME_PATH[Role.MediaPartner], icon: Newspaper },
  ],
  [Role.Member]: [{ label: 'Feed', path: ROLE_HOME_PATH[Role.Member], icon: UserRound }],
  [Role.ForgeAdmin]: [
    { label: 'Dashboard', path: ROLE_HOME_PATH[Role.ForgeAdmin], icon: LayoutDashboard, end: true },
    { label: 'Batches', path: '/admin/batches', icon: Layers },
    { label: 'Courses', path: '/admin/courses', icon: BookOpen },
    { label: 'Students', path: '/admin/students', icon: GraduationCap },
    { label: 'Trainers', path: '/admin/trainers', icon: Presentation },
    { label: 'Mentors', path: '/admin/mentors', icon: UserRoundCheck },
    { label: 'Course Admins', path: '/admin/course-admins', icon: PenTool },
    { label: 'Colleges', path: '/admin/colleges', icon: Landmark },
    { label: 'Access Control', path: '/admin/users', icon: ShieldCheck },
    { label: 'Notices', path: '/admin/notices', icon: Megaphone },
  ],
  // Courses is not `end`: the editor, roster and preview pages live under
  // /course-admin/courses and keep it highlighted.
  [Role.CourseAdmin]: [
    { label: 'Dashboard', path: '/course-admin', icon: LayoutDashboard, end: true },
    { label: 'Courses', path: '/course-admin/courses', icon: BookOpen },
    { label: 'Batches', path: '/course-admin/batches', icon: Layers },
    { label: 'Course Content', path: '/course-admin/content', icon: FolderOpen },
    { label: 'Assessments', path: '/course-admin/assessments', icon: ClipboardCheck },
    { label: 'Progress & Certificates', path: '/course-admin/progress', icon: Award },
    { label: 'Student Enrollment', path: '/course-admin/enrollment', icon: UserPlus, end: true },
    { label: 'Class Scheduling', path: '/course-admin/scheduling', icon: CalendarClock, end: true },
  ],
};
