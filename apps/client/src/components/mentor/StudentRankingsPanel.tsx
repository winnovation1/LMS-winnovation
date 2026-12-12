import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { MentorStudentFormModal, type MentorStudentFormValues } from './MentorStudentFormModal';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  BarChart3,
  Calendar,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  Filter,
  Search,
  Star,
  Trophy,
  Upload,
  UserCheck,
  Users,
  X,
  Pencil,
  UserPlus,
} from 'lucide-react';
import {
  useAssignedStudents,
  useMentorSessions,
  useStudentProfiles,
  useUpdateBookingSession,
} from '../../features/mentor/hooks';
import type {
  AssignedStudent,
  ScoreBreakdown,
  StudentProfileDetail,
  StudentStatus,
} from '../../features/mentor/types';
import {
  exportRowsToExcel,
  parseAttendanceSpreadsheet,
  parseSavedAttendanceNote,
  type AttendanceRosterStudent,
} from '../../lib/attendanceImport';
import { Card } from '../ui/Card';
import { Badge, type BadgeTone } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ProgressBar } from '../ui/ProgressBar';
import { Modal } from '../ui/Modal';
import { PageLoading } from '../ui/PageLoading';

type ScoreTier = 'all' | 'ready' | 'building' | 'attention';

interface RankedStudentRow extends AssignedStudent {
  rank: number;
  builderScore: number;
  profile?: StudentProfileDetail;
}

const STATUS_BADGE: Record<StudentStatus, { tone: BadgeTone; label: string }> = {
  on_track: { tone: 'green', label: 'On Track' },
  at_risk: { tone: 'red', label: 'At Risk' },
  not_started: { tone: 'slate', label: 'Not Started' },
};

const SCORE_BREAKDOWN_META: { key: keyof ScoreBreakdown; label: string }[] = [
  { key: 'project', label: 'Project (40%)' },
  { key: 'mentor', label: 'Mentor Rating (30%)' },
  { key: 'events', label: 'Events (20%)' },
  { key: 'team', label: 'Team Collaboration (10%)' },
];

function rankBadgeClass(rank: number): string {
  if (rank === 1) return 'border-amber-300 bg-amber-50 text-amber-700';
  if (rank === 2) return 'border-slate-300 bg-slate-100 text-slate-700';
  if (rank === 3) return 'border-orange-300 bg-orange-50 text-orange-700';
  return 'border-slate-200 bg-white text-slate-500';
}

function tierMatches(score: number, tier: ScoreTier): boolean {
  if (tier === 'ready') return score >= 70;
  if (tier === 'building') return score >= 40 && score < 70;
  if (tier === 'attention') return score < 40;
  return true;
}

function isStudentPresentInMap(row: RankedStudentRow, map: Record<string, boolean>): boolean {
  const key = (row.email ?? row.id).toLowerCase();
  return map[key] ?? true;
}

function getStudentInitials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function AttendanceToggleButton({
  isPresent,
  onToggle,
}: {
  isPresent: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
        isPresent
          ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
          : 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100'
      }`}
    >
      {isPresent ? '✓ Present' : '✗ Absent'}
    </button>
  );
}

function ScoreBreakdownPanel({
  breakdown,
  onClose,
  className = '',
}: {
  breakdown: ScoreBreakdown;
  onClose: () => void;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-1.5">
        <span className="text-xs font-semibold text-slate-900">Score Breakdown</span>
        <button
          type="button"
          onClick={onClose}
          className="text-slate-400 hover:text-slate-600 cursor-pointer"
        >
          <X size={13} />
        </button>
      </div>
      <div className="space-y-1.5 text-xs">
        {SCORE_BREAKDOWN_META.map((item) => (
          <div key={item.key} className="flex items-center justify-between gap-2">
            <span className="text-slate-600">{item.label}</span>
            <span className="font-semibold text-slate-900">{breakdown[item.key]}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SkillChips({ skills, className = '' }: { skills: string[]; className?: string }) {
  if (skills.length === 0) {
    return <span className="text-xs text-slate-400">—</span>;
  }
  return (
    <div className={`flex flex-wrap gap-1 ${className}`}>
      {skills.slice(0, 3).map((skill) => (
        <span
          key={skill}
          className="whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-700"
        >
          {skill}
        </span>
      ))}
      {skills.length > 3 && (
        <span className="whitespace-nowrap rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500">
          +{skills.length - 3}
        </span>
      )}
    </div>
  );
}

/**
 * Interactive Student Rankings leaderboard backed by live Builder Scores and
 * synced session attendance persistence (`PATCH /api/bookings/:id`).
 */
export function StudentRankingsPanel() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlSessionId = searchParams.get('sessionId') ?? '';

  const { data: students, isLoading: studentsLoading } = useAssignedStudents();
  const { data: profiles, isLoading: profilesLoading } = useStudentProfiles();
  const { data: sessions, isLoading: sessionsLoading } = useMentorSessions();
  const updateBooking = useUpdateBookingSession();

  const [search, setSearch] = useState('');
  const [tier, setTier] = useState<ScoreTier>('all');
  const [selectedSessionId, setSelectedSessionId] = useState<string>(urlSessionId);
  const [onlySessionStudents, setOnlySessionStudents] = useState<boolean>(Boolean(urlSessionId));
  const [attendanceMap, setAttendanceMap] = useState<Record<string, boolean>>({});
  const [dirtyAttendance, setDirtyAttendance] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [selectedEmails, setSelectedEmails] = useState<Set<string>>(new Set());
  const [breakdownStudentId, setBreakdownStudentId] = useState<string | null>(null);
  const [detailStudentId, setDetailStudentId] = useState<string | null>(null);
  const [studentForm, setStudentForm] = useState<MentorStudentFormValues | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync if user navigates directly from Sessions -> Mark Attendance for a specific session
  useEffect(() => {
    if (urlSessionId) {
      setSelectedSessionId(urlSessionId);
      setOnlySessionStudents(true);
      window.scrollTo({ top: 0 });
    }
  }, [urlSessionId]);

  function openStudentDetail(studentId: string) {
    setBreakdownStudentId(null);
    setDetailStudentId(studentId);
  }

  // Order sessions so upcoming sessions appear first, followed by recent completed ones
  const orderedSessions = useMemo(() => {
    const list = [...(sessions ?? [])];
    return list.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'Upcoming' ? -1 : 1;
      const tA = a.scheduledAt ? new Date(a.scheduledAt).getTime() : 0;
      const tB = b.scheduledAt ? new Date(b.scheduledAt).getTime() : 0;
      return a.status === 'Upcoming' ? tA - tB : tB - tA;
    });
  }, [sessions]);

  const activeSession =
    orderedSessions.find((s) => s.id === selectedSessionId) ?? orderedSessions[0];

  // Hydrate attendance map whenever active session or saved note changes
  useEffect(() => {
    const parsed = parseSavedAttendanceNote(activeSession?.note);
    const normalized: Record<string, boolean> = {};
    for (const [email, val] of Object.entries(parsed)) {
      normalized[email.toLowerCase()] = val;
    }
    setAttendanceMap(normalized);
    setDirtyAttendance(false);
    setSaveNotice(null);
    setSaveError(null);
    setImportNotice(null);
  }, [activeSession?.id, activeSession?.note]);

  // Rank every assigned student globally by Builder Score descending -> Course % -> Name
  const rankedStudents = useMemo<RankedStudentRow[]>(() => {
    if (!students) return [];
    const enriched = students.map((student) => {
      const profile = profiles?.[student.id];
      const builderScore = profile?.builderScore ?? student.score;
      return { ...student, builderScore, profile };
    });

    enriched.sort((a, b) => {
      if (b.builderScore !== a.builderScore) return b.builderScore - a.builderScore;
      const progA = a.courseProgressPercent ?? 0;
      const progB = b.courseProgressPercent ?? 0;
      if (progB !== progA) return progB - progA;
      return a.name.localeCompare(b.name);
    });

    return enriched.map((row, idx) => ({ ...row, rank: idx + 1 }));
  }, [students, profiles]);

  const sessionInviteeEmails = useMemo(() => {
    const set = new Set<string>();
    if (!activeSession) return set;
    for (const email of activeSession.attendeeEmails ?? []) {
      if (email.trim()) set.add(email.trim().toLowerCase());
    }
    if (activeSession.requesterEmail?.trim()) {
      set.add(activeSession.requesterEmail.trim().toLowerCase());
    }
    const saved = parseSavedAttendanceNote(activeSession.note);
    for (const email of Object.keys(saved)) {
      if (email.trim()) set.add(email.trim().toLowerCase());
    }
    return set;
  }, [activeSession]);

  const scopeStudents = useMemo(() => {
    if (!onlySessionStudents || !activeSession) return rankedStudents;
    return rankedStudents.filter(
      (s) => s.email && sessionInviteeEmails.has(s.email.toLowerCase())
    );
  }, [rankedStudents, onlySessionStudents, activeSession, sessionInviteeEmails]);

  const roster = useMemo<AttendanceRosterStudent[]>(
    () =>
      scopeStudents
        .filter((s): s is RankedStudentRow & { email: string } => Boolean(s.email))
        .map((s) => ({ name: s.name, email: s.email, team: s.team })),
    [scopeStudents]
  );

  // Filter by score tier and search query (prioritizing name, also matching email/team/skills)
  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return scopeStudents.filter((row) => {
      if (!tierMatches(row.builderScore, tier)) return false;
      if (!query) return true;
      return [row.name, row.email ?? '', row.team, row.course, ...(row.skills ?? [])].some((v) =>
        v.toLowerCase().includes(query)
      );
    });
  }, [scopeStudents, tier, search]);

  const tierCounts = useMemo(
    () => ({
      all: scopeStudents.length,
      ready: scopeStudents.filter((s) => s.builderScore >= 70).length,
      building: scopeStudents.filter((s) => s.builderScore >= 40 && s.builderScore < 70).length,
      attention: scopeStudents.filter((s) => s.builderScore < 40).length,
    }),
    [scopeStudents]
  );

  const avgBuilderScore = useMemo(() => {
    if (scopeStudents.length === 0) return 0;
    const sum = scopeStudents.reduce((acc, s) => acc + s.builderScore, 0);
    return Math.round(sum / scopeStudents.length);
  }, [scopeStudents]);

  const totalPresentCount = useMemo(
    () => scopeStudents.filter((row) => isStudentPresentInMap(row, attendanceMap)).length,
    [scopeStudents, attendanceMap]
  );

  const allVisibleSelected =
    filteredRows.length > 0 &&
    filteredRows.every((row) => selectedEmails.has((row.email ?? row.id).toLowerCase()));

  if (studentsLoading || profilesLoading || sessionsLoading || !students) {
    return <PageLoading variant="rankings" label="Loading student rankings…" />;
  }

  function setStudentAttendance(key: string, present: boolean) {
    setAttendanceMap((prev) => ({ ...prev, [key.toLowerCase()]: present }));
    setDirtyAttendance(true);
    setSaveNotice(null);
  }

  function toggleRowAttendance(row: RankedStudentRow) {
    const key = (row.email ?? row.id).toLowerCase();
    const current = attendanceMap[key] ?? true;
    setStudentAttendance(key, !current);
  }

  function toggleRowSelection(row: RankedStudentRow) {
    const key = (row.email ?? row.id).toLowerCase();
    setSelectedEmails((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleSelectAllVisible() {
    setSelectedEmails((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        filteredRows.forEach((r) => next.delete((r.email ?? r.id).toLowerCase()));
      } else {
        filteredRows.forEach((r) => next.add((r.email ?? r.id).toLowerCase()));
      }
      return next;
    });
  }

  function bulkMark(keys: string[], present: boolean) {
    if (keys.length === 0) return;
    setAttendanceMap((prev) => {
      const next = { ...prev };
      keys.forEach((key) => {
        next[key.toLowerCase()] = present;
      });
      return next;
    });
    setDirtyAttendance(true);
    setSaveNotice(null);
  }

  async function handleSaveAttendance() {
    if (!activeSession) {
      setSaveError('Schedule or select a session first to persist attendance.');
      return;
    }
    setSaveError(null);
    setSaveNotice(null);

    const summary = scopeStudents
      .map((s) => {
        const identifier = s.email ?? s.id;
        const present = attendanceMap[identifier.toLowerCase()] ?? true;
        return `${s.name} (${identifier}) [${present ? 'Present' : 'Absent'}]`;
      })
      .join(', ');

    const notePayload = `Attendance: ${summary} · Recorded at ${new Date().toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
    })}`;

    try {
      await updateBooking.mutateAsync({
        bookingId: activeSession.id,
        note: notePayload,
        status: 'completed',
      });
      setDirtyAttendance(false);
      setSaveNotice(
        `Attendance saved for "${activeSession.title}" (${totalPresentCount}/${scopeStudents.length} Present).`
      );
    } catch {
      setSaveError('Could not save attendance. Please try again.');
    }
  }

  async function handleExcelImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportNotice(null);
    setSaveError(null);

    try {
      const buf = await file.arrayBuffer();
      const result = await parseAttendanceSpreadsheet(buf, roster);
      if (result.totalRows === 0) {
        setSaveError('No rows found in uploaded spreadsheet.');
        return;
      }
      const nextUpdates: Record<string, boolean> = {};
      for (const [email, val] of Object.entries(result.updates)) {
        nextUpdates[email.toLowerCase()] = val;
      }
      setAttendanceMap((prev) => ({ ...prev, ...nextUpdates }));
      setDirtyAttendance(true);
      const unmatchedMsg =
        result.unmatched.length > 0 ? ` · Unmatched: ${result.unmatched.slice(0, 3).join(', ')}` : '';
      setImportNotice(`Imported ${result.matchedCount} of ${result.totalRows} row(s)${unmatchedMsg}`);
    } catch {
      setSaveError('Could not read file. Upload a valid .xlsx, .xls, or .csv spreadsheet.');
    }
  }

  async function handleExportRankings() {
    const rows = filteredRows.map((row) => ({
      Rank: `#${row.rank}`,
      Name: row.name,
      Email: row.email ?? '',
      Team: row.team,
      Domain: row.domain ?? '',
      BuilderScore: row.builderScore,
      Course: row.course,
      CourseProgress: `${row.courseProgressPercent ?? 0}%`,
      Status: STATUS_BADGE[row.status].label,
      SessionAttendance: isStudentPresentInMap(row, attendanceMap) ? 'Present' : 'Absent',
      OverallAttendance:
        row.attendanceSessionCount && row.attendanceSessionCount > 0
          ? `${row.attendancePresentCount ?? 0}/${row.attendanceSessionCount}`
          : 'No prior sessions',
    }));

    await exportRowsToExcel(rows, 'Student Rankings', 'mentor-student-rankings.xlsx');
  }

  const detailRow = rankedStudents.find((r) => r.id === detailStudentId) ?? null;

  return (
    <div className="space-y-5">
      {/* KPI Overview Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
            <span>{onlySessionStudents ? 'Session Invitees' : 'Ranked Mentees'}</span>
            <Users size={15} className="shrink-0 text-blue-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900">{scopeStudents.length}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
            <span>Citadel Ready (70+)</span>
            <Trophy size={15} className="shrink-0 text-amber-500" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-emerald-700">{tierCounts.ready}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
            <span>Avg Builder Score</span>
            <BarChart3 size={15} className="shrink-0 text-blue-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900">{avgBuilderScore} / 100</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
            <span>Session Attendance</span>
            <UserCheck size={15} className="shrink-0 text-emerald-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900">
            {totalPresentCount} / {scopeStudents.length}
          </p>
        </Card>
      </div>

      {/* Main Leaderboard Card */}
      <Card className="p-0 overflow-hidden">
        {/* Toolbar: Header, Search, Tier Filter, Session Selector & Attendance Save */}
        <div className="border-b border-slate-100 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900">Student Rankings</h2>
                <Badge tone="blue">{filteredRows.length} Shown</Badge>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Ranked live by Builder Score with quick Present / Absent session attendance marking.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleExcelImport}
                className="hidden"
              />
              <Button
                variant="secondary"
                className="text-xs"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} /> Import Excel
              </Button>
              <Button variant="secondary" className="text-xs" onClick={handleExportRankings}>
                <Download size={14} /> Export Excel
              </Button>
              <Button className="text-xs" onClick={() => setStudentForm({ name: '', email: '' })}>
                <UserPlus size={14} /> Add Student
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            {/* Search by Student Name */}
            <div className="relative w-full xl:max-w-xs">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student by name, email, or skill…"
                aria-label="Search students by name in ranklist"
                className="w-full rounded-lg border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear name search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Session Picker + Apply/Remove Session Filter + Save Attendance */}
            <div className="flex flex-wrap items-center gap-2 xl:flex-nowrap">
              {orderedSessions.length > 0 ? (
                <>
                  <select
                    value={activeSession?.id ?? ''}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedSessionId(nextId);
                      setSelectedEmails(new Set());
                      if (urlSessionId) {
                        const nextParams = new URLSearchParams(searchParams);
                        nextParams.set('sessionId', nextId);
                        setSearchParams(nextParams, { replace: true });
                      }
                    }}
                    aria-label="Target session for attendance"
                    className="w-full sm:w-auto sm:max-w-[260px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    {orderedSessions.map((session) => (
                      <option key={session.id} value={session.id}>
                        {session.status} · {session.title} ({session.dateLabel})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      setOnlySessionStudents((prev) => !prev);
                      setSelectedEmails(new Set());
                    }}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition cursor-pointer ${
                      onlySessionStudents
                        ? 'border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-slate-50'
                    }`}
                  >
                    {onlySessionStudents ? (
                      <>
                        <X size={13} />
                        Remove Session Filter
                      </>
                    ) : (
                      <>
                        <Filter size={13} />
                        Apply Session Filter
                      </>
                    )}
                  </button>
                  <Button
                    onClick={handleSaveAttendance}
                    disabled={updateBooking.isPending}
                    className="shrink-0 text-xs"
                  >
                    <Check size={14} />
                    {updateBooking.isPending
                      ? 'Saving…'
                      : dirtyAttendance
                        ? 'Save Attendance*'
                        : 'Save Attendance'}
                  </Button>
                </>
              ) : (
                <Link
                  to="/mentor/sessions"
                  className="text-xs font-medium text-blue-600 hover:underline"
                >
                  Schedule a session to persist attendance →
                </Link>
              )}
            </div>
          </div>

          {onlySessionStudents && activeSession && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-blue-800">
              <div className="flex flex-wrap items-center gap-2">
                <Filter size={13} className="shrink-0 text-blue-600" />
                <span>
                  Session filter active: <strong>{activeSession.title}</strong> ({activeSession.dateLabel}) ·{' '}
                  <strong>{scopeStudents.length}</strong> attendee(s) shown
                </span>
              </div>
              <Link
                to="/mentor/sessions"
                className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
              >
                <ArrowLeft size={12} /> Back to Sessions
              </Link>
            </div>
          )}

          {/* Score Tier Filter Pills & Quick Bulk Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { value: 'all', label: `All (${tierCounts.all})` },
                  { value: 'ready', label: `Citadel Ready ≥70 (${tierCounts.ready})` },
                  { value: 'building', label: `Building 40–69 (${tierCounts.building})` },
                  { value: 'attention', label: `Needs Attention <40 (${tierCounts.attention})` },
                ] as const
              ).map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setTier(item.value)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer ${
                    tier === item.value
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {selectedEmails.size > 0 ? (
                <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1">
                  <span className="font-semibold text-blue-800">{selectedEmails.size} selected:</span>
                  <button
                    type="button"
                    onClick={() => bulkMark([...selectedEmails], true)}
                    className="font-semibold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Mark Present
                  </button>
                  <span className="text-slate-300">·</span>
                  <button
                    type="button"
                    onClick={() => bulkMark([...selectedEmails], false)}
                    className="font-semibold text-rose-700 hover:underline cursor-pointer"
                  >
                    Mark Absent
                  </button>
                  <span className="text-slate-300">·</span>
                  <button
                    type="button"
                    onClick={() => setSelectedEmails(new Set())}
                    className="text-slate-500 hover:text-slate-700 cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      bulkMark(
                        filteredRows.map((r) => r.email ?? r.id),
                        true
                      )
                    }
                    className="font-semibold text-emerald-700 hover:underline cursor-pointer"
                  >
                    All Present
                  </button>
                  <span className="text-slate-300">·</span>
                  <button
                    type="button"
                    onClick={() =>
                      bulkMark(
                        filteredRows.map((r) => r.email ?? r.id),
                        false
                      )
                    }
                    className="font-semibold text-rose-700 hover:underline cursor-pointer"
                  >
                    All Absent
                  </button>
                </div>
              )}
            </div>
          </div>

          {saveNotice && (
            <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
              {saveNotice}
            </p>
          )}
          {importNotice && (
            <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-800">
              {importNotice} — click &ldquo;Save Attendance&rdquo; to persist changes.
            </p>
          )}
          {saveError && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {saveError}
            </p>
          )}
        </div>

        {/* Mobile Card View (< md) */}
        <div className="divide-y divide-slate-100 md:hidden">
          {filteredRows.length === 0 && (
            <p className="py-12 px-4 text-center text-sm text-slate-400">
              {search.trim()
                ? `No students found matching "${search.trim()}".`
                : 'No students match this score tier.'}
            </p>
          )}
          {filteredRows.map((row) => {
            const key = (row.email ?? row.id).toLowerCase();
            const isSelected = selectedEmails.has(key);
            const isPresent = isStudentPresentInMap(row, attendanceMap);
            const statusInfo = STATUS_BADGE[row.status];
            const breakdown = row.profile?.scoreBreakdown;
            const showingBreakdown = breakdownStudentId === row.id;
            const skills = row.skills ?? [];

            return (
              <div
                key={row.id}
                className={`space-y-3 p-4 ${isSelected ? 'bg-blue-50/40' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleRowSelection(row)}
                      aria-label={`Select ${row.name}`}
                      className="h-3.5 w-3.5 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span
                      className={`inline-flex h-6 min-w-[2rem] shrink-0 items-center justify-center rounded-full border px-1.5 text-[11px] font-bold ${rankBadgeClass(
                        row.rank
                      )}`}
                    >
                      #{row.rank}
                    </span>
                  </div>
                  <Button
                    variant="secondary"
                    className="shrink-0 px-2.5 py-1 text-xs"
                    onClick={() => openStudentDetail(row.id)}
                  >
                    <Eye size={13} /> View
                  </Button>
                </div>

                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700">
                    {getStudentInitials(row.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => openStudentDetail(row.id)}
                      className="truncate text-left text-sm font-semibold text-slate-900 hover:text-blue-600 cursor-pointer block max-w-full"
                    >
                      {row.name}
                    </button>
                    <p className="truncate text-xs text-slate-500">{row.email ?? '—'}</p>
                    <p className="truncate text-[11px] text-slate-400">
                      {row.team}
                      {row.domain ? ` · ${row.domain}` : ''}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 rounded-xl bg-slate-50/80 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        {row.builderScore}
                        <span className="text-xs font-normal text-slate-400">/100</span>
                      </span>
                      {breakdown && (
                        <button
                          type="button"
                          onClick={() =>
                            setBreakdownStudentId(showingBreakdown ? null : row.id)
                          }
                          className="inline-flex items-center gap-1 rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-blue-300 hover:text-blue-700 cursor-pointer"
                        >
                          <BarChart3 size={10} /> Pillars
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={statusInfo.tone}>{statusInfo.label}</Badge>
                      <span className="text-xs font-medium text-slate-600">
                        {row.courseProgressPercent ?? 0}%
                      </span>
                    </div>
                  </div>
                  <ProgressBar percent={row.builderScore} />
                  <p className="truncate text-xs text-slate-500">{row.course}</p>
                  {showingBreakdown && breakdown && (
                    <ScoreBreakdownPanel
                      breakdown={breakdown}
                      onClose={() => setBreakdownStudentId(null)}
                      className="rounded-lg border border-slate-200 bg-white p-2.5"
                    />
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <SkillChips skills={skills} />
                  </div>
                  <div className="flex items-center gap-2">
                    {row.attendanceSessionCount !== undefined && row.attendanceSessionCount > 0 && (
                      <span className="text-[11px] text-slate-400">
                        History: {row.attendancePresentCount ?? 0}/{row.attendanceSessionCount}
                      </span>
                    )}
                    <AttendanceToggleButton
                      isPresent={isPresent}
                      onToggle={() => toggleRowAttendance(row)}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Rankings Table (>= md) */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[820px] border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="w-10 py-3 pl-4 pr-2">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    aria-label="Select all visible students"
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                </th>
                <th className="w-16 py-3 px-2">Rank</th>
                <th className="py-3 px-3">Student Profile</th>
                <th className="py-3 px-3">Builder Score</th>
                <th className="py-3 px-3">Course &amp; Status</th>
                <th className="py-3 px-3">Skills</th>
                <th className="py-3 px-3">Attendance</th>
                <th className="py-3 pl-3 pr-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-sm text-slate-400">
                    {search.trim()
                      ? `No students found matching "${search.trim()}".`
                      : 'No students match this score tier.'}
                  </td>
                </tr>
              )}

              {filteredRows.map((row) => {
                const key = (row.email ?? row.id).toLowerCase();
                const isSelected = selectedEmails.has(key);
                const isPresent = isStudentPresentInMap(row, attendanceMap);
                const statusInfo = STATUS_BADGE[row.status];
                const breakdown = row.profile?.scoreBreakdown;
                const showingBreakdown = breakdownStudentId === row.id;
                const skills = row.skills ?? [];

                return (
                  <tr
                    key={row.id}
                    className={`transition-colors hover:bg-slate-50/80 ${
                      isSelected ? 'bg-blue-50/40' : ''
                    }`}
                  >
                    <td className="py-3.5 pl-4 pr-2 align-middle">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleRowSelection(row)}
                        aria-label={`Select ${row.name}`}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                    </td>

                    <td className="py-3.5 px-2 align-middle">
                      <span
                        className={`inline-flex h-7 min-w-[2.2rem] items-center justify-center rounded-full border px-2 text-xs font-bold ${rankBadgeClass(
                          row.rank
                        )}`}
                      >
                        #{row.rank}
                      </span>
                    </td>

                    <td className="py-3.5 px-3 align-middle">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700">
                          {getStudentInitials(row.name)}
                        </span>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => openStudentDetail(row.id)}
                            className="font-semibold text-slate-900 hover:text-blue-600 text-left cursor-pointer"
                          >
                            {row.name}
                          </button>
                          <p className="truncate text-xs text-slate-500">{row.email ?? '—'}</p>
                          <p className="text-[11px] text-slate-400">
                            {row.team}
                            {row.domain ? ` · ${row.domain}` : ''}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-3 align-middle relative">
                      <div className="w-36">
                        <div className="mb-1 flex items-center justify-between">
                          <span className="text-sm font-bold text-slate-900">
                            {row.builderScore}
                            <span className="text-xs font-normal text-slate-400">/100</span>
                          </span>
                          {breakdown && (
                            <button
                              type="button"
                              onClick={() =>
                                setBreakdownStudentId(showingBreakdown ? null : row.id)
                              }
                              className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-blue-100 hover:text-blue-700 cursor-pointer"
                            >
                              <BarChart3 size={10} /> Pillars
                            </button>
                          )}
                        </div>
                        <ProgressBar percent={row.builderScore} />
                      </div>

                      {showingBreakdown && breakdown && (
                        <ScoreBreakdownPanel
                          breakdown={breakdown}
                          onClose={() => setBreakdownStudentId(null)}
                          className="absolute left-3 top-full z-20 mt-1 w-60 rounded-xl border border-slate-200 bg-white p-3 shadow-lg"
                        />
                      )}
                    </td>

                    <td className="py-3.5 px-3 align-middle">
                      <div className="max-w-[180px] space-y-1">
                        <div className="flex items-center gap-2">
                          <Badge tone={statusInfo.tone}>{statusInfo.label}</Badge>
                          <span className="text-xs font-medium text-slate-600">
                            {row.courseProgressPercent ?? 0}%
                          </span>
                        </div>
                        <p className="truncate text-xs text-slate-500" title={row.course}>
                          {row.course}
                        </p>
                      </div>
                    </td>

                    <td className="py-3.5 px-3 align-middle">
                      <SkillChips skills={skills} className="max-w-[220px]" />
                    </td>

                    <td className="py-3.5 px-3 align-middle">
                      <div className="space-y-1">
                        <AttendanceToggleButton
                          isPresent={isPresent}
                          onToggle={() => toggleRowAttendance(row)}
                        />
                        {row.attendanceSessionCount !== undefined && row.attendanceSessionCount > 0 && (
                          <p className="text-[11px] text-slate-400">
                            History: {row.attendancePresentCount ?? 0}/{row.attendanceSessionCount}
                          </p>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 pl-3 pr-4 text-right align-middle">
                      <Button
                        variant="secondary"
                        className="text-xs"
                        onClick={() => openStudentDetail(row.id)}
                      >
                        <Eye size={13} /> View
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Complete Student Profile Detail Modal */}
      <MentorStudentFormModal
        open={Boolean(studentForm)}
        student={studentForm}
        onClose={() => setStudentForm(null)}
      />

      <Modal open={Boolean(detailRow)} onClose={() => setDetailStudentId(null)}>
        {detailRow && (
          <div className="max-h-[80vh] overflow-y-auto pr-1">
            <div className="mb-4 flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-700">
                  #{detailRow.rank}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">{detailRow.name}</h3>
                    <Badge tone={STATUS_BADGE[detailRow.status].tone}>
                      {STATUS_BADGE[detailRow.status].label}
                    </Badge>
                  </div>
                  <p className="truncate text-xs text-slate-500">
                    {detailRow.email} · {detailRow.team}
                    {detailRow.domain ? ` · ${detailRow.domain}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  variant="secondary"
                  className="!px-3 !py-1.5 text-xs"
                  onClick={() =>
                    setStudentForm({
                      id: detailRow.id,
                      name: detailRow.name,
                      email: detailRow.email ?? '',
                      domain: detailRow.domain ?? null,
                      skills: detailRow.skills ?? [],
                      linkedIn: detailRow.linkedIn ?? null,
                      teamName: detailRow.team,
                    })
                  }
                >
                  <Pencil size={13} /> Edit Info
                </Button>
                <button
                  type="button"
                  onClick={() => setDetailStudentId(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Session Attendance Toggle inside Modal */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div>
                <p className="text-xs font-semibold text-slate-800">
                  Attendance ({activeSession ? activeSession.title : 'Selected Session'})
                </p>
                <p className="text-[11px] text-slate-500">
                  Prior sessions attended: {detailRow.attendancePresentCount ?? 0} /{' '}
                  {detailRow.attendanceSessionCount ?? 0}
                </p>
              </div>
              <button
                type="button"
                onClick={() => toggleRowAttendance(detailRow)}
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold cursor-pointer ${
                  isStudentPresentInMap(detailRow, attendanceMap)
                    ? 'border-emerald-300 bg-emerald-100 text-emerald-800'
                    : 'border-rose-300 bg-rose-100 text-rose-800'
                }`}
              >
                {isStudentPresentInMap(detailRow, attendanceMap) ? '✓ Present' : '✗ Absent'}
              </button>
            </div>

            {/* Builder Score Breakdown */}
            <div className="mb-4 rounded-xl border border-blue-100 bg-blue-50/50 p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Award size={14} className="text-blue-600" /> Builder Score (Rank #{detailRow.rank})
                </span>
                <span className="text-sm font-bold text-blue-700">{detailRow.builderScore} / 100</span>
              </div>
              {detailRow.profile?.scoreBreakdown && (
                <div className="grid grid-cols-2 gap-2">
                  {SCORE_BREAKDOWN_META.map((item) => {
                    const val = detailRow.profile!.scoreBreakdown![item.key];
                    return (
                      <div
                        key={item.key}
                        className="rounded-lg border border-blue-100 bg-white px-2.5 py-1.5"
                      >
                        <div className="mb-1 flex justify-between text-[11px]">
                          <span className="text-slate-600">{item.label}</span>
                          <span className="font-semibold text-slate-900">{val}%</span>
                        </div>
                        <ProgressBar percent={val} />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Skills & LinkedIn */}
            {(detailRow.skills?.length || detailRow.linkedIn) && (
              <div className="mb-4 space-y-2">
                {detailRow.skills && detailRow.skills.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {detailRow.skills.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-700"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                )}
                {detailRow.linkedIn && (
                  <a
                    href={detailRow.linkedIn}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                  >
                    <ExternalLink size={12} /> LinkedIn Profile
                  </a>
                )}
              </div>
            )}

            {/* Courses */}
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Courses &amp; Sprint Progress
            </h4>
            <div className="mb-4 space-y-2.5">
              {detailRow.profile?.courses.map((course) => (
                <div key={course.name}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">{course.name}</span>
                    {course.progressPercent >= 100 ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                        <CheckCircle2 size={12} /> 100%
                      </span>
                    ) : (
                      <span className="text-slate-500">{course.progressPercent}%</span>
                    )}
                  </div>
                  <ProgressBar percent={course.progressPercent} />
                </div>
              ))}
            </div>

            {detailRow.profile?.upcomingSessionLabel && (
              <div className="mb-4 flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                <Calendar size={14} className="text-slate-400" /> Next Session:{' '}
                {detailRow.profile.upcomingSessionLabel}
              </div>
            )}

            {/* Feedback History */}
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Recent Feedback &amp; Ratings
            </h4>
            <div className="divide-y divide-slate-100">
              {(!detailRow.profile?.feedbackHistory ||
                detailRow.profile.feedbackHistory.length === 0) && (
                <p className="py-3 text-center text-xs text-slate-400">No feedback recorded yet.</p>
              )}
              {detailRow.profile?.feedbackHistory.map((entry, idx) => (
                <div key={`${entry.dateLabel}-${idx}`} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[11px] text-slate-400">
                      {entry.dateLabel} ·{' '}
                      {entry.source === 'milestone' ? 'Milestone Review' : 'Session Note'}
                    </span>
                    <span className="flex items-center gap-0.5">
                      {Array.from({ length: entry.rating }).map((_, starIdx) => (
                        <Star
                          key={starIdx}
                          size={11}
                          className="fill-amber-400 text-amber-400"
                        />
                      ))}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700">{entry.note}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
