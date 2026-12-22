import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarPlus,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Pencil,
  Plus,
  Search,
  UserCheck,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  useAssignedStudents,
  useMentorSessions,
  useScheduleSession,
  useUpdateBookingSession,
} from '../../features/mentor/hooks';
import type { MentorSessionStatus } from '../../features/mentor/types';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Tabs } from '../../components/ui/Tabs';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { PageLoading } from '../../components/ui/PageLoading';
import { parseAgendaItems } from '../../lib/agenda';
import { apiErrorMessage } from '../../lib/apiErrorMessage';
import { parseSavedAttendanceNote } from '../../lib/attendanceImport';
import { toLocalDateTimeInputs } from '../../lib/dateInputs';
import { isValidEmail, isValidHttpUrl, validateFutureDateTime } from '../../lib/formValidation';

const DEFAULT_MEETING_LINK = 'https://meet.google.com/forgeloom-mentor-1';

const TABS: { value: MentorSessionStatus; label: string }[] = [
  { value: 'Upcoming', label: 'Upcoming' },
  { value: 'Completed', label: 'Completed' },
];

export function SessionsPage() {
  const navigate = useNavigate();
  const { data: sessions, isLoading: sessionsLoading } = useMentorSessions();
  const scheduleSession = useScheduleSession();
  const [tab, setTab] = useState<MentorSessionStatus>('Upcoming');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [selectedEmails, setSelectedEmails] = useState<string[]>([]);
  const [studentPickerSearch, setStudentPickerSearch] = useState('');
  const [extraEmailInput, setExtraEmailInput] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [agendaText, setAgendaText] = useState('');
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  const { data: assignedStudents } = useAssignedStudents();
  const updateBooking = useUpdateBookingSession();

  const filtered = useMemo(() => (sessions ?? []).filter((s) => s.status === tab), [sessions, tab]);
  const selected = sessions?.find((s) => s.id === selectedId) ?? filtered[0];

  // Attendance state preview synced from session note
  const [attendanceMap, setAttendanceMap] = useState<Record<string, boolean>>({});
  const [attendanceSaved, setAttendanceSaved] = useState(false);

  // Meeting Link state
  const [isEditingLink, setIsEditingLink] = useState(false);
  const [customLink, setCustomLink] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Inline Agenda editor state
  const [isEditingAgenda, setIsEditingAgenda] = useState(false);
  const [customAgenda, setCustomAgenda] = useState('');
  const [agendaError, setAgendaError] = useState<string | null>(null);

  // Reschedule modal state
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleTime, setRescheduleTime] = useState('');
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);

  const activeMeetingLink = selected?.meetingLink || DEFAULT_MEETING_LINK;

  // Sync attendance, agenda, and meeting link state when selected session changes
  useEffect(() => {
    if (selected?.note && selected.note.includes('Attendance:')) {
      setAttendanceSaved(true);
      const parsed = parseSavedAttendanceNote(selected.note);
      const normalized: Record<string, boolean> = {};
      for (const [email, val] of Object.entries(parsed)) {
        normalized[email.toLowerCase()] = val;
      }
      setAttendanceMap(normalized);
    } else {
      setAttendanceSaved(false);
      setAttendanceMap({});
    }
    setIsEditingLink(false);
    setCustomLink(selected?.meetingLink || DEFAULT_MEETING_LINK);
    setLinkError(null);
    setIsEditingAgenda(false);
    setCustomAgenda((selected?.agenda ?? []).join('\n'));
    setAgendaError(null);
  }, [selected?.id, selected?.note, selected?.meetingLink, selected?.agenda]);

  async function handleSaveAgenda() {
    if (!selected) return;
    setAgendaError(null);
    try {
      await updateBooking.mutateAsync({
        bookingId: selected.id,
        agenda: parseAgendaItems(customAgenda),
      });
      setIsEditingAgenda(false);
    } catch (err) {
      setAgendaError(apiErrorMessage(err, 'Could not save agenda. Please try again.'));
    }
  }

  function openRescheduleModal() {
    if (!selected) return;
    const { date: d, time: t } = toLocalDateTimeInputs(selected.scheduledAt);
    setRescheduleDate(d);
    setRescheduleTime(t);
    setRescheduleError(null);
    setRescheduleOpen(true);
  }

  async function handleRescheduleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!selected || !rescheduleDate || !rescheduleTime) {
      setRescheduleError('Please select both a date and a time.');
      return;
    }
    const { scheduledAt: nextAt, error: dateError } = validateFutureDateTime(
      rescheduleDate,
      rescheduleTime
    );
    if (!nextAt) {
      setRescheduleError(dateError ?? 'Please enter a valid date and time.');
      return;
    }
    setRescheduleError(null);
    try {
      await updateBooking.mutateAsync({
        bookingId: selected.id,
        scheduledAt: nextAt.toISOString(),
        status: 'upcoming',
      });
      setRescheduleOpen(false);
    } catch (err) {
      setRescheduleError(
        apiErrorMessage(err, 'Could not reschedule this session. Please try again.')
      );
    }
  }

  async function handleSaveMeetingLink() {
    if (!selected) return;
    const trimmed = customLink.trim();
    if (!isValidHttpUrl(trimmed)) {
      setLinkError('Please enter a valid http:// or https:// meeting link.');
      return;
    }
    setLinkError(null);
    try {
      await updateBooking.mutateAsync({
        bookingId: selected.id,
        meetingLink: trimmed,
      });
      setIsEditingLink(false);
    } catch (err) {
      setLinkError(apiErrorMessage(err, 'Could not update meeting link. Please try again.'));
    }
  }

  function handleCopyLink() {
    navigator.clipboard.writeText(activeMeetingLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  // Assigned mentees selectable when scheduling + invited session roster for display
  const assignedWithEmails = useMemo(
    () => (assignedStudents ?? []).filter((s): s is typeof s & { email: string } => Boolean(s.email)),
    [assignedStudents]
  );

  const uniqueTeams = useMemo(
    () =>
      Array.from(new Set(assignedWithEmails.map((s) => s.team).filter((t) => t && t !== 'No Team'))).sort(),
    [assignedWithEmails]
  );

  const filteredAssignedForPicker = useMemo(() => {
    const q = studentPickerSearch.trim().toLowerCase();
    if (!q) return assignedWithEmails;
    return assignedWithEmails.filter((s) =>
      [s.name, s.email, s.team].some((v) => v.toLowerCase().includes(q))
    );
  }, [assignedWithEmails, studentPickerSearch]);

  const customAddedEmails = useMemo(() => {
    const assignedSet = new Set(assignedWithEmails.map((s) => s.email.toLowerCase()));
    return selectedEmails.filter((email) => !assignedSet.has(email));
  }, [selectedEmails, assignedWithEmails]);

  const invitees = useMemo(() => {
    const studentByEmail = new Map(
      assignedWithEmails.map((s) => [s.email.toLowerCase(), s])
    );
    const seen = new Set<string>();
    const list: { name: string; email: string; team: string }[] = [];

    const sourceEmails =
      selected?.attendeeEmails && selected.attendeeEmails.length > 0
        ? selected.attendeeEmails
        : selected?.requesterEmail
          ? [selected.requesterEmail]
          : [];

    for (const rawEmail of sourceEmails) {
      const normalized = rawEmail.trim().toLowerCase();
      if (!normalized || seen.has(normalized)) continue;
      seen.add(normalized);
      const match = studentByEmail.get(normalized);
      list.push({
        name: match?.name || normalized.split('@')[0] || normalized,
        email: normalized,
        team: match?.team || 'Invited Student',
      });
    }

    if (attendanceSaved) {
      for (const email of Object.keys(attendanceMap)) {
        const normalized = email.trim().toLowerCase();
        if (!normalized || seen.has(normalized)) continue;
        seen.add(normalized);
        const match = studentByEmail.get(normalized);
        list.push({
          name: match?.name || normalized.split('@')[0] || normalized,
          email: normalized,
          team: match?.team || 'Recorded Student',
        });
      }
    }

    return list;
  }, [assignedWithEmails, selected?.attendeeEmails, selected?.requesterEmail, attendanceSaved, attendanceMap]);

  function toggleStudentEmail(email: string) {
    const normalized = email.trim().toLowerCase();
    setSelectedEmails((prev) =>
      prev.includes(normalized) ? prev.filter((e) => e !== normalized) : [...prev, normalized]
    );
  }

  function toggleTeamSelection(teamName: string) {
    const teamEmails = assignedWithEmails
      .filter((s) => s.team === teamName)
      .map((s) => s.email.toLowerCase());
    if (teamEmails.length === 0) return;

    const allChecked = teamEmails.every((e) => selectedEmails.includes(e));
    setSelectedEmails((prev) => {
      if (allChecked) {
        return prev.filter((e) => !teamEmails.includes(e));
      }
      return Array.from(new Set([...prev, ...teamEmails]));
    });
  }

  function parseManualEmails(raw: string): string[] {
    return raw
      .split(/[\s,;]+/)
      .map((token) => token.trim().toLowerCase())
      .filter(Boolean);
  }

  function addManualEmails() {
    const tokens = parseManualEmails(extraEmailInput);
    if (tokens.length === 0) return;
    const invalid = tokens.filter((email) => !isValidEmail(email));
    if (invalid.length > 0) {
      setScheduleError(`Please enter valid email address(es): ${invalid.join(', ')}`);
      return;
    }
    setScheduleError(null);
    setSelectedEmails((prev) => Array.from(new Set([...prev, ...tokens])));
    setExtraEmailInput('');
  }

  function goToFilteredRankings(sessionId: string) {
    navigate(`/mentor/rankings?sessionId=${encodeURIComponent(sessionId)}`);
  }

  if (sessionsLoading) {
    return <PageLoading variant="split" label="Loading mentor sessions…" />;
  }

  async function handleSchedule(event: FormEvent) {
    event.preventDefault();
    const pendingManual = parseManualEmails(extraEmailInput);
    const combinedEmails = Array.from(new Set([...selectedEmails, ...pendingManual]));
    const trimmedTitle = title.trim();

    if (!trimmedTitle || combinedEmails.length === 0 || !date || !time) {
      setScheduleError('Enter a session title, date, time, and select at least one student.');
      return;
    }

    const invalidEmails = combinedEmails.filter((email) => !isValidEmail(email));
    if (invalidEmails.length > 0) {
      setScheduleError(`Invalid student email address(es): ${invalidEmails.join(', ')}`);
      return;
    }

    const { scheduledAt, error: dateError } = validateFutureDateTime(date, time);
    if (!scheduledAt) {
      setScheduleError(dateError ?? 'Please choose a future date and time.');
      return;
    }

    setScheduleError(null);
    const parsedAgenda = parseAgendaItems(agendaText);
    try {
      await scheduleSession.mutateAsync({
        studentEmails: combinedEmails,
        title: trimmedTitle,
        scheduledAt: scheduledAt.toISOString(),
        agenda: parsedAgenda.length > 0 ? parsedAgenda : undefined,
      });
      setTitle('');
      setSelectedEmails([]);
      setStudentPickerSearch('');
      setExtraEmailInput('');
      setDate('');
      setTime('');
      setAgendaText('');
      setShowForm(false);
      setTab('Upcoming');
    } catch (err) {
      setScheduleError(
        apiErrorMessage(
          err,
          'Could not schedule this session. Verify all student emails belong to your college.'
        )
      );
    }
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Sessions</h1>
          <p className="text-sm text-slate-500">Schedule and manage sessions with your teams.</p>
        </div>
        <Button onClick={() => setShowForm((prev) => !prev)}>
          <CalendarPlus size={16} /> Schedule Session
        </Button>
      </div>

      {showForm && (
        <Card className="mb-6">
          <h2 className="mb-4 font-semibold text-slate-900">New Session</h2>
          <form onSubmit={handleSchedule} noValidate className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label
                className="mb-1 block text-sm font-medium text-slate-700"
                htmlFor="session-title"
              >
                Title
              </label>
              <Input
                id="session-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Sprint Check-in"
              />
            </div>

            <div>
              <label
                className="mb-1 block text-sm font-medium text-slate-700"
                htmlFor="session-date"
              >
                Date
              </label>
              <Input
                id="session-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div>
              <label
                className="mb-1 block text-sm font-medium text-slate-700"
                htmlFor="session-time"
              >
                Time
              </label>
              <Input
                id="session-time"
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
            </div>

            {/* Assigned Student Checkbox Picker */}
            <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-sm font-medium text-slate-800">
                    Add Students
                  </span>
                  <span className="ml-2 rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                    {selectedEmails.length} selected
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {uniqueTeams.map((teamName) => {
                    const teamMembers = assignedWithEmails.filter((s) => s.team === teamName);
                    const allIn =
                      teamMembers.length > 0 &&
                      teamMembers.every((m) => selectedEmails.includes(m.email.toLowerCase()));
                    return (
                      <button
                        key={teamName}
                        type="button"
                        onClick={() => toggleTeamSelection(teamName)}
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                          allIn
                            ? 'border-blue-500 bg-blue-600 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        {allIn ? '✓ ' : '+ '}
                        {teamName}
                      </button>
                    );
                  })}
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedEmails(assignedWithEmails.map((s) => s.email.toLowerCase()))
                    }
                    className="font-semibold text-blue-600 hover:underline cursor-pointer"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedEmails([])}
                    className="text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={studentPickerSearch}
                  onChange={(e) => setStudentPickerSearch(e.target.value)}
                  placeholder="Filter assigned students by name, team, or email…"
                  aria-label="Filter assigned students"
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                {studentPickerSearch && (
                  <button
                    type="button"
                    onClick={() => setStudentPickerSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <div className="grid max-h-48 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {filteredAssignedForPicker.length === 0 && (
                  <p className="col-span-full py-3 text-center text-xs text-slate-400">
                    No assigned students matching your filter.
                  </p>
                )}
                {filteredAssignedForPicker.map((student) => {
                  const normalized = student.email.toLowerCase();
                  const checked = selectedEmails.includes(normalized);
                  return (
                    <label
                      key={student.id}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-xs transition ${
                        checked
                          ? 'border-blue-400 bg-blue-50/80 text-slate-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleStudentEmail(normalized)}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate font-semibold text-slate-900">
                            {student.name}
                          </span>
                          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            {student.team}
                          </span>
                        </div>
                        <p className="truncate text-[11px] text-slate-500">{student.email}</p>
                      </div>
                    </label>
                  );
                })}
              </div>

              {/* Optional manual email input for additional college students */}
              <div className="space-y-2 border-t border-slate-200/70 pt-2.5">
                <div className="flex gap-2">
                  <Input
                    type="text"
                    value={extraEmailInput}
                    onChange={(e) => setExtraEmailInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        addManualEmails();
                      }
                    }}
                    placeholder="Add extra student email(s), comma-separated (optional)"
                    className="bg-white text-xs"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={addManualEmails}
                    className="shrink-0 text-xs"
                  >
                    <Plus size={13} /> Add
                  </Button>
                </div>
                {customAddedEmails.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {customAddedEmails.map((email) => (
                      <span
                        key={email}
                        className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-medium text-blue-700"
                      >
                        {email}
                        <button
                          type="button"
                          onClick={() => toggleStudentEmail(email)}
                          className="text-blue-500 hover:text-blue-800"
                        >
                          <X size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="sm:col-span-2">
              <label
                className="mb-1 block text-sm font-medium text-slate-700"
                htmlFor="session-agenda"
              >
                Agenda <span className="font-normal text-slate-400">(optional, one topic per line)</span>
              </label>
              <textarea
                id="session-agenda"
                rows={3}
                value={agendaText}
                onChange={(e) => setAgendaText(e.target.value)}
                placeholder={'Review Sprint 1 deliverables\nDiscuss database schema\nPlan next milestone'}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            {scheduleError && <p className="text-sm text-red-600 sm:col-span-2">{scheduleError}</p>}
            <div className="flex gap-3 sm:col-span-2">
              <Button type="submit" className="flex-1" disabled={scheduleSession.isPending}>
                {scheduleSession.isPending ? 'Scheduling…' : 'Confirm Session'}
              </Button>
              <Button type="button" variant="secondary" onClick={() => setShowForm(false)}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-0">
          <div className="px-4 pt-2">
            <Tabs tabs={TABS} value={tab} onChange={setTab} />
          </div>
          <div className="flex flex-col divide-y divide-slate-100 p-4">
            {filtered.length === 0 && (
              <p className="py-8 text-center text-sm text-slate-400">No sessions here.</p>
            )}
            {filtered.map((session) => (
              <button
                key={session.id}
                type="button"
                onClick={() => setSelectedId(session.id)}
                className={`flex items-center gap-3 py-4 text-left first:pt-0 last:pb-0 ${
                  (selected?.id ?? filtered[0]?.id) === session.id ? 'text-blue-700' : ''
                }`}
              >
                <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                  <span className="text-xs font-medium">{session.monthLabel}</span>
                  <span className="text-sm font-bold">{session.dayLabel}</span>
                </div>
                <div className="flex-1">
                  <p className="text-sm font-medium text-slate-900">{session.title}</p>
                  <p className="text-xs text-slate-500">
                    {session.team} · {session.timeLabel}
                  </p>
                </div>
                <Badge tone={session.status === 'Upcoming' ? 'blue' : 'slate'}>
                  {session.status}
                </Badge>
              </button>
            ))}
          </div>
        </Card>

        {selected ? (
          <Card>
            <Badge tone={selected.status === 'Upcoming' ? 'blue' : 'slate'}>
              {selected.status} Session
            </Badge>
            <h2 className="mt-2 text-lg font-semibold text-slate-900">{selected.title}</h2>
            <p className="flex items-center gap-1 text-sm text-slate-500">
              <Users size={14} /> {selected.team}
            </p>
            {invitees.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {invitees.map((inv) => (
                  <span
                    key={inv.email}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700"
                  >
                    {inv.name}
                    <span className="text-slate-400">({inv.team})</span>
                  </span>
                ))}
              </div>
            )}

            <div className="my-4 grid grid-cols-2 gap-3 border-y border-slate-100 py-4 sm:grid-cols-3">
              <div className="text-center">
                <p className="text-xs font-semibold text-slate-900">{selected.dateLabel}</p>
                <p className="text-xs text-slate-500">Date</p>
              </div>
              <div className="text-center">
                <p className="text-xs font-semibold text-slate-900">{selected.timeLabel}</p>
                <p className="text-xs text-slate-500">Time</p>
              </div>
              <div className="text-center">
                <p className="flex items-center justify-center gap-1 text-xs font-semibold text-slate-900">
                  <Video size={12} /> {selected.mode}
                </p>
                <p className="text-xs text-slate-500">Mode</p>
              </div>
            </div>

            {/* Live Video Meeting Room Bar */}
            <div className="mb-5 rounded-xl border border-blue-100 bg-gradient-to-r from-blue-50/70 to-indigo-50/50 p-4">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-2 w-2 shrink-0 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="whitespace-nowrap text-xs font-semibold uppercase tracking-wider text-slate-700">
                    Virtual Meeting Room
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    title="Copy Meeting Link"
                    className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-50 cursor-pointer"
                  >
                    {copiedLink ? (
                      <>
                        <Check size={12} className="text-emerald-600" />
                        <span className="text-emerald-600">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy size={12} />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingLink((prev) => !prev);
                      setLinkError(null);
                    }}
                    title="Edit Meeting Link"
                    className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-50 cursor-pointer"
                  >
                    <Pencil size={11} />
                    <span>{isEditingLink ? 'Cancel' : 'Edit'}</span>
                  </button>
                </div>
              </div>

              {isEditingLink ? (
                <div className="mt-2">
                  <div className="flex gap-2">
                    <Input
                      value={customLink}
                      onChange={(e) => setCustomLink(e.target.value)}
                      placeholder="https://meet.google.com/..."
                      className="text-xs"
                    />
                    <Button
                      onClick={handleSaveMeetingLink}
                      disabled={updateBooking.isPending || !customLink.trim()}
                      className="text-xs px-3 py-1 shrink-0"
                    >
                      Save
                    </Button>
                  </div>
                  {linkError && <p className="mt-1.5 text-xs text-red-600">{linkError}</p>}
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2 truncate">
                    <Video size={16} className="shrink-0 text-blue-600" />
                    <span className="truncate text-xs font-mono font-medium text-slate-700">
                      {activeMeetingLink}
                    </span>
                  </div>
                  <a
                    href={activeMeetingLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.99] shrink-0"
                  >
                    <Video size={14} />
                    <span>Start Meeting</span>
                    <ExternalLink size={12} className="opacity-80" />
                  </a>
                </div>
              )}
            </div>

            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Agenda</h3>
              <button
                type="button"
                onClick={() => {
                  setIsEditingAgenda((prev) => !prev);
                  setCustomAgenda((selected.agenda ?? []).join('\n'));
                  setAgendaError(null);
                }}
                className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-50 cursor-pointer"
              >
                <Pencil size={11} />
                <span>
                  {isEditingAgenda
                    ? 'Cancel'
                    : selected.agenda.length === 0
                      ? 'Add Agenda'
                      : 'Edit'}
                </span>
              </button>
            </div>
            {isEditingAgenda ? (
              <div className="space-y-2">
                <textarea
                  rows={3}
                  value={customAgenda}
                  onChange={(e) => setCustomAgenda(e.target.value)}
                  placeholder={'One topic per line, e.g.\nReview Sprint 1 deliverables\nPlan next steps'}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                {agendaError && <p className="text-xs text-red-600">{agendaError}</p>}
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setIsEditingAgenda(false)}
                    className="text-xs px-3 py-1"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    onClick={handleSaveAgenda}
                    disabled={updateBooking.isPending}
                    className="text-xs px-3 py-1"
                  >
                    {updateBooking.isPending ? 'Saving…' : 'Save Agenda'}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {selected.agenda.length === 0 && (
                  <p className="text-sm text-slate-400">No agenda set yet.</p>
                )}
                <div className="flex flex-col gap-2">
                  {selected.agenda.map((item) => (
                    <span key={item} className="flex items-center gap-2 text-sm text-slate-600">
                      <CheckCircle2 size={14} className="text-slate-300" /> {item}
                    </span>
                  ))}
                </div>
              </>
            )}

            {/* Compact Session Attendance Bar */}
            <div className="mt-6 border-t border-slate-100 pt-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <UserCheck size={16} className="text-blue-600" />
                  <h3 className="text-sm font-semibold text-slate-900">Session Attendance</h3>
                </div>
                {attendanceSaved ? (
                  <span className="flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                    <Check size={12} strokeWidth={2.5} /> Recorded
                  </span>
                ) : (
                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                    Pending
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800">
                    {attendanceSaved
                      ? `${invitees.filter((i) => attendanceMap[i.email] ?? true).length} of ${invitees.length} Students Present`
                      : `${invitees.length} Student${invitees.length === 1 ? '' : 's'} Invited`}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {attendanceSaved
                      ? 'Recorded via Student Rankings. Click to update or filter.'
                      : 'Click Mark Attendance to open Student Rankings for this session.'}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  onClick={() => goToFilteredRankings(selected.id)}
                  className="shrink-0 whitespace-nowrap text-xs"
                >
                  <UserCheck size={14} /> {attendanceSaved ? 'Edit Attendance' : 'Mark Attendance'}
                </Button>
              </div>
            </div>

            {selected.status === 'Upcoming' && (
              <div className="mt-6 flex flex-wrap gap-3 border-t border-slate-100 pt-4">
                <Button
                  variant="secondary"
                  className="min-w-[120px] flex-1 whitespace-nowrap"
                  onClick={openRescheduleModal}
                >
                  Reschedule
                </Button>
                <a
                  href={activeMeetingLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-w-[140px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700"
                >
                  <Video size={16} /> Start Session
                </a>
                <Button
                  className="min-w-[155px] flex-1 whitespace-nowrap"
                  onClick={() => goToFilteredRankings(selected.id)}
                >
                  <UserCheck size={16} /> Mark Attendance
                </Button>
              </div>
            )}
          </Card>
        ) : (
          <Card className="flex items-center justify-center text-sm text-slate-400">
            No session selected.
          </Card>
        )}
      </div>

      {/* Reschedule Session Modal */}
      <Modal open={rescheduleOpen} onClose={() => setRescheduleOpen(false)}>
        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Reschedule Session</h2>
            <p className="mt-0.5 text-xs text-slate-500">{selected?.title}</p>
          </div>
          <button
            type="button"
            onClick={() => setRescheduleOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleRescheduleSubmit} noValidate className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="reschedule-date"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                New Date
              </label>
              <Input
                id="reschedule-date"
                type="date"
                required
                value={rescheduleDate}
                onChange={(e) => setRescheduleDate(e.target.value)}
              />
            </div>
            <div>
              <label
                htmlFor="reschedule-time"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                New Time
              </label>
              <Input
                id="reschedule-time"
                type="time"
                required
                value={rescheduleTime}
                onChange={(e) => setRescheduleTime(e.target.value)}
              />
            </div>
          </div>

          {rescheduleError && <p className="text-xs text-red-600">{rescheduleError}</p>}

          <div className="flex gap-3 border-t border-slate-100 pt-3">
            <Button
              type="button"
              variant="secondary"
              className="flex-1"
              onClick={() => setRescheduleOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" className="flex-1" disabled={updateBooking.isPending}>
              {updateBooking.isPending ? 'Saving…' : 'Confirm Reschedule'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
