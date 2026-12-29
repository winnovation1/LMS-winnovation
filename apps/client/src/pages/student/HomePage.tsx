import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  MoreHorizontal,
  MoreVertical,
  ArrowRight,
  Mail,
  Video,
  Layers,
  Quote,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import {
  useStudentCourses,
  useStudentMentor,
  useStudentStats,
  useStudentUpcomingEvents,
  useCalendarEntries,
} from '../../features/student/hooks';
import { MessageMentorModal } from '../../components/mentor/MessageMentorModal';
import { LiveEventsList } from '../../components/home/LiveEventsList';
import { AchieversSlider } from '../../components/home/AchieversSlider';

export function HomePage() {
  const { user } = useAuth();
  const { data: stats, isLoading: statsLoading } = useStudentStats();
  const { data: coursesData, isLoading: coursesLoading } = useStudentCourses();
  const { isLoading: eventsLoading } = useStudentUpcomingEvents();
  const { data: mentorData, isLoading: mentorLoading } = useStudentMentor();
  const { data: calendarData } = useCalendarEntries();

  const [messageOpen, setMessageOpen] = useState(false);
  const [eventTab, setEventTab] = useState<'upcoming' | 'registered'>('upcoming');

  if (statsLoading || coursesLoading || eventsLoading || mentorLoading) {
    return (
      <div className="p-6">
        <div className="mb-6 h-8 w-72 animate-pulse rounded bg-slate-200" />
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="h-24 animate-pulse rounded-xl bg-slate-200" />
          <div className="h-24 animate-pulse rounded-xl bg-slate-200" />
          <div className="h-24 animate-pulse rounded-xl bg-slate-200" />
          <div className="h-24 animate-pulse rounded-xl bg-slate-200" />
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="h-64 animate-pulse rounded-xl bg-slate-200" />
          <div className="h-64 animate-pulse rounded-xl bg-slate-200" />
          <div className="h-64 animate-pulse rounded-xl bg-slate-200" />
        </div>
      </div>
    );
  }

  const firstName = user?.email.split('@')[0] ?? 'student1';

  const allCourseCards = (coursesData ?? []).map((c, i) => ({
    id: c.id + '-' + i,
    courseId: c.id,
    title: c.name,
    status:
      c.status === 'in_progress'
        ? 'In Progress'
        : c.status === 'completed'
          ? 'Completed'
          : 'Not Started',
    progress: c.progressPercent,
    variant: ['deep-blue', 'light-swoosh', 'navy-sphere', 'sky-gradient'][i % 4],
  }));

  const upcomingEvents = (calendarData ?? [])
    .filter((e) => e.date >= new Date().toISOString().slice(0, 10))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => ({
      id: e.id,
      month: new Date(e.date + 'T00:00:00')
        .toLocaleString('en-US', { month: 'short' })
        .toUpperCase(),
      day: String(Number(e.date.slice(8, 10))),
      title: e.title,
      timeLocation: e.timeLabel + ' - ' + e.location,
      icon: Video,
    }));
  return (
    <div className="w-full max-w-[1520px] mx-auto flex flex-col xl:flex-row gap-7">
      {/* ================= LEFT / CENTER MAIN CONTENT ================= */}
      <div className="flex-1 flex flex-col gap-6 min-w-0">
        {/* 1. WELCOME SECTION */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col">
            <span className="text-[11px] font-bold text-[#2161F5] tracking-[0.16em] uppercase">
              GOOD TO SEE YOU AGAIN
            </span>
            <h1 className="text-[28px] sm:text-[34px] font-extrabold text-[#15213D] tracking-tight mt-0.5">
              Welcome back, {firstName}
            </h1>
            <p className="text-[14px] sm:text-[14.5px] text-[#617594] mt-1">
              Keep learning, keep building. Your next milestone is closer than you think.
            </p>
          </div>

          {/* Right Motivational Note */}
          <div className="hidden lg:flex items-center gap-3 pl-4">
            <div className="w-[2px] h-9 bg-blue-500/70 rounded-full" />
            <div className="text-[12px] font-medium text-slate-500 leading-snug">
              Small progress
              <br />
              every day creates
              <br />
              big results.
            </div>
          </div>
        </section>

        {/* 2. FOUR STATISTICS CARDS */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Courses Enrolled */}
          <div className="forge-dashboard-card p-5 stat-card relative overflow-hidden flex flex-col justify-between min-h-[140px]">
            <div className="flex items-center justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl overflow-hidden stat-icon shadow-xs transition-transform duration-300 hover:scale-105">
                <img
                  src="/images/dashboard/courses.svg"
                  alt="Courses Enrolled"
                  className="h-full w-full object-contain"
                />
              </div>
            </div>
            <div className="relative z-10 mt-3">
              <div className="text-[26px] sm:text-[28px] font-extrabold text-[#15213D] leading-none">
                {stats?.coursesEnrolled ?? 6}
              </div>
              <div className="text-[12px] font-medium text-[#617594] mt-1.5">Courses Enrolled</div>
            </div>
            {/* Sparkline Blue SVG */}
            <svg
              className="absolute right-3 bottom-3 w-16 h-8 pointer-events-none stroke-[#2161F5] fill-none opacity-80"
              viewBox="0 0 64 32"
            >
              <path d="M 0 24 Q 16 28 28 16 T 50 12 T 64 6" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>

          {/* Card 2: Tasks Completed */}
          <div className="forge-dashboard-card p-5 stat-card relative overflow-hidden flex flex-col justify-between min-h-[140px]">
            <div className="flex items-center justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl overflow-hidden stat-icon shadow-xs transition-transform duration-300 hover:scale-105">
                <img
                  src="/images/dashboard/tasks.svg"
                  alt="Tasks Completed"
                  className="h-full w-full object-contain"
                />
              </div>
            </div>
            <div className="relative z-10 mt-3">
              <div className="text-[26px] sm:text-[28px] font-extrabold text-[#15213D] leading-none">
                {stats?.tasksCompleted ?? 24}
              </div>
              <div className="text-[12px] font-medium text-[#617594] mt-1.5">Tasks Completed</div>
            </div>
            {/* Sparkline Green SVG */}
            <svg
              className="absolute right-3 bottom-3 w-16 h-8 pointer-events-none stroke-emerald-500 fill-none opacity-80"
              viewBox="0 0 64 32"
            >
              <path d="M 0 26 Q 18 26 30 18 T 52 14 T 64 8" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>

          {/* Card 3: Current Streak */}
          <div className="forge-dashboard-card p-5 stat-card relative overflow-hidden flex flex-col justify-between min-h-[140px]">
            <div className="flex items-center justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl overflow-hidden stat-icon shadow-xs transition-transform duration-300 hover:scale-105">
                <img
                  src="/images/dashboard/streak.svg"
                  alt="Current Streak"
                  className="h-full w-full object-contain"
                />
              </div>
            </div>
            <div className="relative z-10 mt-3">
              <div className="text-[26px] sm:text-[28px] font-extrabold text-[#15213D] leading-none">
                {stats?.currentStreak ?? 7} days
              </div>
              <div className="text-[12px] font-medium text-[#617594] mt-1.5">Current Streak</div>
            </div>
            {/* Sparkline Orange SVG */}
            <svg
              className="absolute right-3 bottom-3 w-16 h-8 pointer-events-none stroke-amber-500 fill-none opacity-80"
              viewBox="0 0 64 32"
            >
              <path d="M 0 28 Q 16 22 32 20 T 52 10 T 64 6" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>

          {/* Card 4: XP Earned */}
          <div className="forge-dashboard-card p-5 stat-card relative overflow-hidden flex flex-col justify-between min-h-[140px]">
            <div className="flex items-center justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl overflow-hidden stat-icon shadow-xs transition-transform duration-300 hover:scale-105">
                <img
                  src="/images/dashboard/xp.svg"
                  alt="XP Earned"
                  className="h-full w-full object-contain"
                />
              </div>
            </div>
            <div className="relative z-10 mt-3">
              <div className="text-[26px] sm:text-[28px] font-extrabold text-[#15213D] leading-none">
                {stats?.xpEarned ?? 1250}
              </div>
              <div className="text-[12px] font-medium text-[#617594] mt-1.5">XP Earned</div>
            </div>
            {/* Sparkline Purple SVG */}
            <svg
              className="absolute right-3 bottom-3 w-16 h-8 pointer-events-none stroke-purple-500 fill-none opacity-80"
              viewBox="0 0 64 32"
            >
              <path d="M 0 26 Q 16 26 30 18 T 50 14 T 64 4" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
        </section>
{/* 3. RECENT COURSES (My Courses removal approved by Rahul sir) */}
      <section className="forge-dashboard-card p-6 sm:p-7">
        <h2 className="mb-4 text-[18px] font-bold text-[#15213D]">Upcoming / Newly Launched courses</h2>
        {allCourseCards.length === 0 ? (
          <p className="text-[13px] text-[#617594]">Abhi koi course nahi hai.</p>
        ) : (
          <div className="flex flex-col divide-y divide-slate-100">
            {allCourseCards.slice(0, 4).map((c) => (
              <div key={c.id} className="flex items-center justify-between py-3">
                <div>
                  <p className="text-[14px] font-semibold text-[#15213D]">{c.title}</p>
                  <p className="text-[12px] text-[#617594]">{c.status}</p>
                </div>
                <span className="text-[12px] font-semibold text-[#2161F5]">{c.progress ?? 0}%</span>
              </div>
            ))}
          </div>
        )}
      </section>
               {/* 4. UPCOMING EVENTS SECTION WITH GLASS FILTER TABS */}
        <section className="forge-dashboard-card p-6 sm:p-7">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-3">
              <h2 className="text-[18px] sm:text-[19px] font-bold text-[#15213D]">
                Upcoming Events
              </h2>
              {/* Event Glass Tab Switcher */}
              <div className="glass-tab-container">
                <button
                  type="button"
                  onClick={() => setEventTab('upcoming')}
                  className={`glass-filter-tab ${eventTab === 'upcoming'
                      ? 'glass-filter-tab-active'
                      : 'glass-filter-tab-inactive'
                    }`}
                >
                  Upcoming ({upcomingEvents.length})
                </button>
                <button
                  type="button"
                  onClick={() => setEventTab('registered')}
                  className={`glass-filter-tab ${eventTab === 'registered'
                      ? 'glass-filter-tab-active'
                      : 'glass-filter-tab-inactive'
                    }`}
                >
                  My Schedule
                </button>
              </div>
            </div>

            <Link
              to="/student/calendar"
              className="text-[13px] font-semibold text-[#2161F5] hover:underline flex items-center gap-1 transition-colors"
            >
              View Calendar <ArrowRight size={14} />
            </Link>
          </div>

         <LiveEventsList events={upcomingEvents}>
{(evt) => (
              <div
                key={evt.id}
                className="flex items-center justify-between py-3.5 first:pt-1 last:pb-1 group hover:bg-slate-50/50 rounded-xl px-2 -mx-2 transition-colors"
              >
                <div className="flex items-center gap-3.5">
                  {/* Glass Date Badge */}
                  <div className="flex flex-col items-center justify-center h-12 w-12 rounded-xl glass-date-badge shrink-0">
                    <span className="text-[9.5px] font-bold text-[#2161F5] uppercase tracking-wider">
                      {evt.month}
                    </span>
                    <span className="text-[16px] font-black text-[#15213D] leading-none mt-0.5">
                      {evt.day}
                    </span>
                  </div>

                  <div className="flex flex-col">
                    <h3 className="text-[13.5px] font-bold text-[#15213D] leading-tight">
                      {evt.title}
                    </h3>
                    <p className="text-[12px] text-[#617594] mt-1 flex items-center gap-1">
                      {evt.timeLocation}
                    </p>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl glass-pill-btn text-[12px] font-semibold cursor-pointer"
                  >
                    <evt.icon size={13} strokeWidth={2.2} />
                    <span>Join</span>
                  </button>

                  <button
                    type="button"
                    className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                    aria-label="Event options"
                  >
                    <MoreVertical size={16} />
                  </button>
                </div>
              </div>
            )}
          </LiveEventsList>
        </section>
      </div>

      {/* ================= RIGHT INFORMATION COLUMN ================= */}
      <div className="w-full xl:w-[390px] shrink-0 flex flex-col gap-6">
        <AchieversSlider />

        {/* 2. MENTOR ASSIGNED CARD */}
        <div className="forge-dashboard-card p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[15px] font-bold text-[#15213D]">Mentor Assigned</h2>
              <button
                type="button"
                className="text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                aria-label="Mentor options"
              >
                <MoreHorizontal size={18} />
              </button>
            </div>

            {/* Mentor Info */}
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#EAF2FF] text-[#2161F5] font-bold text-sm border border-blue-100 shadow-2xs">
                {mentorData?.initials ?? 'MN'}
              </div>
              <div className="flex flex-col">
                <h3 className="text-[14.5px] font-bold text-[#15213D] leading-tight">
                  {mentorData?.name ?? 'No Mentor Assigned'}
                </h3>
                <p className="text-[11.5px] text-[#617594] mt-0.5">
                  {mentorData?.title ?? 'Book a 1-on-1 session to connect'}
                </p>
              </div>
            </div>

            {/* Quote block */}
            <div className="mt-4 rounded-xl bg-slate-50/90 border border-slate-100 p-3.5 flex items-start gap-2.5">
              <Quote size={15} className="text-slate-300 shrink-0 mt-0.5" />
              <p className="text-[11.5px] text-slate-600 italic leading-relaxed">
                &ldquo;Great mentors don&apos;t just guide, they help you see your own
                potential.&rdquo;
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-2.5">
            {/* Message the mentor through their booking (same flow as the Mentor page) */}
            {mentorData?.bookingId && (
              <button
                type="button"
                onClick={() => setMessageOpen(true)}
                className="w-full flex items-center justify-center gap-1.5 rounded-xl glass-floating-badge py-2 text-[12px] font-semibold text-slate-700 hover:text-[#2161F5] hover:border-blue-200 transition-all cursor-pointer"
              >
                <Mail size={14} className="text-slate-500" />
                <span>Message</span>
              </button>
            )}

            {/* Primary Book Session Button */}
            <Link to="/student/mentor" className="w-full">
              <button
                type="button"
                className="w-full h-10 rounded-xl bg-[#2161F5] hover:bg-[#1748C7] text-white font-semibold text-[13px] flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                <Users size={15} />
                <span>Book a Session</span>
              </button>
            </Link>
          </div>
        </div>

        {/* 3. BOTTOM MOTIVATIONAL CARD */}
        <div className="forge-dashboard-card p-4 sm:p-5 flex items-center justify-between gap-3 group hover:shadow-md transition-shadow">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50/90 border border-blue-100/60 text-[#2161F5] shrink-0 group-hover:scale-105 transition-transform shadow-2xs">
              <Layers size={18} strokeWidth={2.2} />
            </div>
            <div className="flex flex-col">
              <h3 className="text-[13.5px] font-bold text-[#15213D] leading-tight">
                Earn. Learn. Build.
              </h3>
              <p className="text-[11.5px] text-[#617594] mt-0.5">
                Turn your learning into opportunities.
              </p>
            </div>
          </div>

          <button
            type="button"
            className="flex h-8 w-8 items-center justify-center rounded-full glass-pill-btn text-[#2161F5] hover:scale-105 transition-transform shrink-0 cursor-pointer"
            aria-label="Learn more about opportunities"
          >
            <ArrowRight size={14} strokeWidth={2.2} />
          </button>
        </div>
      </div>

      <MessageMentorModal
        open={messageOpen}
        onClose={() => setMessageOpen(false)}
        bookingId={mentorData?.bookingId ?? null}
        mentorName={mentorData?.name ?? 'Mentor'}
        subtitle={mentorData?.bookingTitle}
      />
    </div>
  );
}
