import { useRef, useState } from 'react';
import { GraduationCap } from 'lucide-react';
import type { RosterEntryDto } from '@forge-loom/shared-types';
import { useIssueCertificate, useRoster } from '../trainer/hooks';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { Spinner } from '../../components/ui/Spinner';
import { ApiClientError } from '../../lib/apiClient';
import { apiErrorMessage } from '../../lib/apiErrorMessage';
import { completionLabel, completionPercent, issueAction } from './eligibility';

/**
 * Students on a course with their completion and certificate status, and a
 * manual "Issue certificate" control. Shared by the trainer's course page and
 * the course admin's students page; the server checks the viewer may issue
 * and that the student is eligible — the button state only mirrors that.
 */
export function CertificateRoster({ courseId }: { courseId: string }) {
  const { data: roster, isLoading, error, refetch, isRefetching } = useRoster(courseId);
  const issueCertificate = useIssueCertificate(courseId);

  const [certificateError, setCertificateError] = useState<string | null>(null);
  const [certificateNotice, setCertificateNotice] = useState<string | null>(null);
  const [issuingFor, setIssuingFor] = useState<string | null>(null);
  // Synchronous guard: state updates land a render late, so a fast double
  // click could otherwise send two issue requests.
  const issuingRef = useRef(false);

  async function handleIssue(entry: RosterEntryDto) {
    if (issuingRef.current) return;
    issuingRef.current = true;
    setCertificateError(null);
    setCertificateNotice(null);
    setIssuingFor(entry.enrollmentId);

    try {
      await issueCertificate.mutateAsync(entry.enrollmentId);
      setCertificateNotice(`Certificate issued to ${entry.email}.`);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        // Already issued (another tab, a colleague, or a retried request):
        // not a failure — the roster refreshes to show it.
        setCertificateNotice(`${entry.email} already has a certificate for this course.`);
      } else {
        setCertificateError(
          apiErrorMessage(err, 'Could not issue this certificate. Please try again.')
        );
      }
    } finally {
      issuingRef.current = false;
      setIssuingFor(null);
    }
  }

  return (
    <Card className="mb-6">
      <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-900">
        <GraduationCap size={16} /> Students &amp; certificates
      </h2>
      <p className="mb-3 text-xs text-slate-500">
        Automatic issuance runs when saved progress reaches 80%. In-person progress is calculated from
        attendance records; eligible certificates appear in the student's Certifications page.
      </p>

      {certificateError && (
        <p className="mb-2 text-xs text-red-600" role="alert">
          {certificateError}
        </p>
      )}
      {certificateNotice && !certificateError && (
        <p className="mb-2 text-xs text-green-700" role="status">
          {certificateNotice}
        </p>
      )}

      {isLoading ? (
        <div className="flex justify-center py-6">
          <Spinner label="Loading students" />
        </div>
      ) : error ? (
        <div className="py-4 text-center">
          <p className="text-sm text-red-600">
            {apiErrorMessage(error, "Couldn't load the students on this course.")}
          </p>
          <Button
            variant="secondary"
            className="mt-3"
            onClick={() => void refetch()}
            disabled={isRefetching}
          >
            {isRefetching ? 'Retrying…' : 'Try again'}
          </Button>
        </div>
      ) : !roster || roster.length === 0 ? (
        <p className="py-2 text-sm text-slate-400">No enrolled students yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-slate-100">
          {roster.map((entry) => (
            <RosterRow
              key={entry.enrollmentId}
              entry={entry}
              issuing={issueCertificate.isPending && issuingFor === entry.enrollmentId}
              // One issuance at a time: each one renders and uploads a PDF.
              disabled={issueCertificate.isPending}
              onIssue={() => void handleIssue(entry)}
            />
          ))}
        </ul>
      )}
    </Card>
  );
}

function RosterRow({
  entry,
  issuing,
  disabled,
  onIssue,
}: {
  entry: RosterEntryDto;
  issuing: boolean;
  disabled: boolean;
  onIssue: () => void;
}) {
  const action = issueAction(entry.eligibility);
  const { completion } = entry;

  return (
    <li className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0 sm:flex-nowrap">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-800">{entry.studentName}</p>
        <p className="truncate text-xs text-slate-500">{entry.email}{entry.batchNames.length ? ` · ${entry.batchNames.join(', ')}` : ''}</p>
        <div className="mt-1 flex items-center gap-2">
          <div className="w-32 shrink-0">
            <ProgressBar
              percent={completionPercent(completion, entry.eligibility.policy)}
              colorClassName={completion.isComplete ? 'bg-green-600' : 'bg-blue-600'}
            />
          </div>
          <span className="text-xs text-slate-500">
            {completionLabel(completion, entry.eligibility.policy)}
            {entry.eligibility.policy === 'online_all_lessons' && ` · ${completion.percent}%`}
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-500">Attendance: {entry.attendancePercent === null ? 'No attendance recorded' : `${entry.attendancePercent}%`} · {completion.modulesCompleted}/{completion.modulesTotal} lessons/classes · Assignments {entry.assignmentProgress.submitted}/{entry.assignmentProgress.total} · Assessments {entry.assessmentProgress.submitted}/{entry.assessmentProgress.total}</p>
        {action.kind === 'blocked' && (
          <p className="mt-1 text-xs text-amber-700">{action.reasons.join(' ')}</p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {action.kind === 'issued' ? (
          <Badge tone="green">
            Certificate issued
            {entry.certificate
              ? ` · ${new Date(entry.certificate.issuedAt).toLocaleDateString()}`
              : ''}
          </Badge>
        ) : action.kind === 'issue' ? (
          <>
            <Badge tone="green">Eligible</Badge>
            <Button variant="secondary" onClick={onIssue} disabled={disabled}>
              {issuing ? 'Issuing…' : 'Issue certificate'}
            </Button>
          </>
        ) : (
          <Button
            variant="secondary"
            disabled
            title={action.reasons.join(' ')}
            aria-label={`Issue certificate (unavailable: ${action.reasons.join(' ')})`}
          >
            Not eligible yet
          </Button>
        )}
      </div>
    </li>
  );
}
