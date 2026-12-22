import { useMemo, useState } from 'react';
import { Award, Calendar, CheckCircle2, Search, Star, X } from 'lucide-react';
import { useAssignedStudents, useStudentProfiles } from '../../features/mentor/hooks';
import type { ScoreBreakdown, StudentStatus } from '../../features/mentor/types';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Tabs } from '../../components/ui/Tabs';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { PageLoading } from '../../components/ui/PageLoading';

type TabValue = 'all' | StudentStatus;

const TABS: { value: TabValue; label: string }[] = [
  { value: 'all', label: 'All Students' },
  { value: 'on_track', label: 'On Track' },
  { value: 'at_risk', label: 'At Risk' },
  { value: 'not_started', label: 'Not Started' },
];

const STATUS_BADGE: Record<StudentStatus, { tone: 'green' | 'red' | 'slate'; label: string }> = {
  on_track: { tone: 'green', label: 'On Track' },
  at_risk: { tone: 'red', label: 'At Risk' },
  not_started: { tone: 'slate', label: 'Not Started' },
};

const SCORE_CATEGORIES: { key: keyof ScoreBreakdown; label: string }[] = [
  { key: 'project', label: 'Project (40%)' },
  { key: 'mentor', label: 'Mentor (30%)' },
  { key: 'events', label: 'Events (20%)' },
  { key: 'team', label: 'Team (10%)' },
];

export function StudentsPage() {
  const { data: students, isLoading: studentsLoading } = useAssignedStudents();
  const { data: profiles, isLoading: profilesLoading } = useStudentProfiles();
  const [tab, setTab] = useState<TabValue>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (!students) return [];
    const byTab = tab === 'all' ? students : students.filter((s) => s.status === tab);
    const query = search.trim().toLowerCase();
    if (!query) return byTab;
    return byTab.filter((s) =>
      [s.name, s.team, s.course, s.email ?? ''].some((val) => val.toLowerCase().includes(query))
    );
  }, [students, tab, search]);

  const selectedStudent = filtered.find((s) => s.id === selectedId) ?? filtered[0];
  const selectedProfile = selectedStudent ? profiles?.[selectedStudent.id] : undefined;

  if (studentsLoading || profilesLoading || !students) {
    return <PageLoading variant="split" label="Loading assigned students…" />;
  }

  const builderScore = selectedProfile?.builderScore ?? selectedStudent?.score ?? 0;

  return (
    <div>
      <h1 className="mb-1 text-xl font-semibold text-slate-900">Assigned Students</h1>
      <p className="mb-6 text-sm text-slate-500">
        Track progress, Builder Score, and feedback across all assigned mentees.
      </p>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-0">
          <div className="border-b border-slate-100 px-4 pt-4 pb-2 space-y-2">
            <div className="relative">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by student, team, course, or email…"
                aria-label="Search assigned students"
                className="w-full rounded-lg border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <Tabs tabs={TABS} value={tab} onChange={setTab} />
          </div>

          <div className="flex flex-col divide-y divide-slate-100 p-4">
            {filtered.length === 0 && (
              <p className="py-8 text-center text-sm text-slate-400">
                {search.trim()
                  ? `No students matching "${search.trim()}".`
                  : 'No students in this status.'}
              </p>
            )}
            {filtered.map((student) => {
              const badge = STATUS_BADGE[student.status];
              return (
                <button
                  key={student.id}
                  type="button"
                  onClick={() => setSelectedId(student.id)}
                  className={`flex items-center gap-3 py-4 text-left first:pt-0 last:pb-0 ${
                    selectedStudent?.id === student.id ? 'text-blue-700' : ''
                  }`}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                    {student.name
                      .split(' ')
                      .map((part) => part[0])
                      .join('')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-900">{student.name}</p>
                    <p className="truncate text-xs text-slate-500">
                      {student.team} · {student.course}
                    </p>
                  </div>
                  <div className="text-right">
                    <Badge tone={badge.tone}>{badge.label}</Badge>
                    <p className="mt-1 text-xs text-slate-400">Builder: {student.score}/100</p>
                  </div>
                </button>
              );
            })}
          </div>
        </Card>

        {selectedStudent ? (
          <Card>
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-semibold text-blue-700">
                  {selectedStudent.name
                    .split(' ')
                    .map((part) => part[0])
                    .join('')}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">{selectedStudent.name}</p>
                  <p className="truncate text-xs text-slate-500">
                    {selectedStudent.team}
                    {(selectedProfile?.email ?? selectedStudent.email)
                      ? ` · ${selectedProfile?.email ?? selectedStudent.email}`
                      : ''}
                  </p>
                </div>
              </div>
              <Badge tone={STATUS_BADGE[selectedStudent.status].tone}>
                {STATUS_BADGE[selectedStudent.status].label}
              </Badge>
            </div>

            <div className="mb-5 rounded-xl border border-blue-100 bg-blue-50/50 p-3.5">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Award size={14} className="text-blue-600" /> Builder Score
                </span>
                <span className="text-sm font-bold text-blue-700">{builderScore} / 100</span>
              </div>
              {selectedProfile?.scoreBreakdown && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {SCORE_CATEGORIES.map(({ key, label }) => {
                    const value = selectedProfile.scoreBreakdown![key];
                    return (
                      <div key={key} className="rounded-lg bg-white/90 px-2.5 py-2 border border-blue-100/70">
                        <div className="mb-1 flex items-center justify-between text-[11px]">
                          <span className="font-medium text-slate-600">{label}</span>
                          <span className="font-semibold text-slate-900">{value}%</span>
                        </div>
                        <ProgressBar percent={value} />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <h3 className="mb-2 text-sm font-semibold text-slate-900">Course Progress</h3>
            <div className="mb-4 flex flex-col gap-3">
              {selectedProfile?.courses.map((course) => {
                const completed = course.progressPercent >= 100;
                return (
                  <div key={course.name}>
                    <div className="mb-1 flex items-center justify-between text-sm">
                      <span className="text-slate-700">{course.name}</span>
                      {completed ? (
                        <Badge tone="green">
                          <CheckCircle2 size={11} className="mr-1" /> 100% Completed
                        </Badge>
                      ) : (
                        <span className="text-slate-500">{course.progressPercent}%</span>
                      )}
                    </div>
                    <ProgressBar percent={course.progressPercent} />
                  </div>
                );
              })}
            </div>

            <div className="mb-4 flex items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
              <Calendar size={16} className="text-slate-400" />{' '}
              {selectedProfile?.upcomingSessionLabel}
            </div>

            <h3 className="mb-2 text-sm font-semibold text-slate-900">Feedback History</h3>
            <div className="flex flex-col divide-y divide-slate-100">
              {(!selectedProfile?.feedbackHistory || selectedProfile.feedbackHistory.length === 0) && (
                <p className="py-4 text-center text-xs text-slate-400">
                  No feedback recorded yet.
                </p>
              )}
              {selectedProfile?.feedbackHistory.map((entry, index) => (
                <div key={`${entry.dateLabel}-${index}`} className="py-3 first:pt-0 last:pb-0">
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400">{entry.dateLabel}</span>
                      {entry.source && (
                        <Badge tone={entry.source === 'milestone' ? 'blue' : 'slate'}>
                          {entry.source === 'milestone' ? 'Milestone Review' : 'Session Note'}
                        </Badge>
                      )}
                    </div>
                    <span className="flex items-center gap-0.5 text-xs text-amber-600">
                      {Array.from({ length: entry.rating }).map((_, idx) => (
                        <Star key={idx} size={12} className="fill-amber-500 text-amber-500" />
                      ))}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700">{entry.note}</p>
                </div>
              ))}
            </div>
          </Card>
        ) : (
          <Card className="flex items-center justify-center py-12 text-sm text-slate-400">
            Select a student to inspect progress and feedback.
          </Card>
        )}
      </div>
    </div>
  );
}
