import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, BookOpen, Check, Copy, Download, ShieldCheck } from 'lucide-react';
import type { CertificateDto, StudentCertificateStatusDto } from '@forge-loom/shared-types';
import { useMyCertificates } from '../../features/student/hooks';
import { useCertificateDownload, useCertificateStatus } from '../../features/certificates/hooks';
import {
  completionLabel,
  completionPercent,
  studentCertificateState,
} from '../../features/certificates/eligibility';
import {
  certificateReference,
  formatIssueDate,
  shareableVerifyLink,
  verifyPath,
} from '../../features/certificates/verifyLinks';
import { apiErrorMessage } from '../../lib/apiErrorMessage';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { ProgressBar } from '../../components/ui/ProgressBar';

export function CertificationsPage() {
  const { data: certificates, isLoading, error, refetch, isRefetching } = useMyCertificates();

  return (
    <div>
      <h1 className="mb-1 text-xl font-semibold text-slate-900">Certifications</h1>
      <p className="mb-6 text-sm text-slate-500">
        Certificates earned for completed courses. Each one carries a QR code anyone can scan to
        confirm it is genuine.
      </p>

      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
        Your certificates
        {certificates && certificates.length > 0 && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
            {certificates.length}
          </span>
        )}
      </h2>

      {isLoading ? (
        <div
          className="grid grid-cols-1 gap-4 md:grid-cols-2"
          aria-busy="true"
          aria-label="Loading certificates"
        >
          <CertificateCardSkeleton />
          <CertificateCardSkeleton />
        </div>
      ) : error ? (
        <Card>
          <div className="py-8 text-center">
            <p className="text-sm text-red-600">
              {apiErrorMessage(error, "Couldn't load your certificates.")}
            </p>
            <Button
              variant="secondary"
              className="mt-4"
              onClick={() => void refetch()}
              disabled={isRefetching}
            >
              {isRefetching ? 'Retrying…' : 'Try again'}
            </Button>
          </div>
        </Card>
      ) : !certificates || certificates.length === 0 ? (
        <Card>
          <div className="flex flex-col items-center py-8 text-center">
            <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
              <Award size={22} />
            </span>
            <p className="text-sm font-medium text-slate-700">No certificates yet</p>
            <p className="mt-1 text-sm text-slate-400">
              Complete a course and your trainer will issue your certificate here.
            </p>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {certificates.map((certificate) => (
            <CertificateCard key={certificate.id} certificate={certificate} />
          ))}
        </div>
      )}

      <CourseProgressSection />
    </div>
  );
}

/**
 * Courses still on their way to a certificate. Loaded separately so a
 * failure here never hides certificates already earned.
 */
function CourseProgressSection() {
  const { data: courses, isLoading, error, refetch, isRefetching } = useCertificateStatus();
  const pending = (courses ?? []).filter((course) => !course.certificateId);

  return (
    <section className="mt-8" aria-labelledby="course-progress-heading">
      <h2 id="course-progress-heading" className="mb-3 text-sm font-semibold text-slate-900">
        Working towards
      </h2>
      {isLoading ? (
        <Card>
          <p className="py-6 text-center text-sm text-slate-400">Loading your courses…</p>
        </Card>
      ) : error ? (
        <Card>
          <div className="py-6 text-center">
            <p className="text-sm text-red-600">
              {apiErrorMessage(error, "Couldn't load your course progress.")}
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
        </Card>
      ) : pending.length === 0 ? (
        <Card>
          <p className="py-6 text-center text-sm text-slate-400">
            {courses && courses.length > 0
              ? 'Every course you’re enrolled in has its certificate.'
              : 'Enroll in a course to start working towards a certificate.'}
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
         {[...pending]
  .sort((a, b) => {
    const diff =
      completionPercent(b.completion, b.eligibility.policy) -
      completionPercent(a.completion, a.eligibility.policy);
    return diff !== 0 ? diff : a.courseTitle.localeCompare(b.courseTitle);
  })
  .map((course) => (
            <CourseStatusCard key={course.enrollmentId} course={course} />
          ))}
        </div>
      )}
    </section>
  );
}

function CourseStatusCard({ course }: { course: StudentCertificateStatusDto }) {
  const state = studentCertificateState(course);
  const { completion } = course;
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
          <BookOpen size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <Link
            to={`/student/courses/${course.courseId}`}
            className="block truncate text-sm font-semibold text-slate-900 hover:text-blue-600"
          >
            {course.courseTitle}
          </Link>
          <p className="text-xs text-slate-500">
            {completionLabel(completion, course.eligibility.policy)}
          </p>
        </div>
        {state.kind === 'eligible' ? (
          <Badge tone="green">Complete</Badge>
        ) : (
          <Badge tone="slate">{completionPercent(completion, course.eligibility.policy)}%</Badge>
        )}
      </div>
      <ProgressBar
        percent={completionPercent(completion, course.eligibility.policy)}
        colorClassName={completion.isComplete ? 'bg-green-600' : 'bg-blue-600'}
      />
      {state.kind !== 'issued' && <p className="text-xs text-slate-600">{state.message}</p>}
    </Card>
  );
}

function CertificateCard({ certificate }: { certificate: CertificateDto }) {
  const download = useCertificateDownload();
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  const shareLink = shareableVerifyLink(certificate, window.location.origin);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 2500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  // Asks the server for a freshly signed link each time (it expires after an
  // hour and is only issued to the certificate's owner).
  function handleDownload() {
    if (download.isPending) return;
    setDownloadError(null);
    download.mutate(certificate.id, {
      onError: (err) =>
        setDownloadError(apiErrorMessage(err, "Couldn't prepare the download. Please try again.")),
    });
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(shareLink);
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
  }

  return (
    <Card className="relative flex flex-col gap-4 overflow-hidden">
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#0460FF] via-[#1A4FB8] to-[#F7931E]"
      />
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#FFF5EB] text-[#F7931E] ring-1 ring-orange-100">
          <Award size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#F7931E]">
            Winnovation · Certificate of completion
          </p>
          <h3 className="mt-0.5 break-words text-sm font-semibold leading-snug text-slate-900">
            {certificate.courseTitle}
          </h3>
        </div>
        <Badge tone="green">
          <ShieldCheck size={12} className="mr-1" /> Verifiable
        </Badge>
      </div>

      <dl className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 px-3 py-2.5 text-xs">
        <div className="min-w-0">
          <dt className="text-slate-500">Issued</dt>
          <dd className="font-medium text-slate-800">{formatIssueDate(certificate.issuedAt)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-slate-500">Issued by</dt>
          <dd className="truncate font-medium text-slate-800" title={certificate.issuingBody}>
            {certificate.issuingBody}
          </dd>
        </div>
        <div className="col-span-2 min-w-0">
          <dt className="text-slate-500">Reference</dt>
          <dd className="font-mono font-medium text-slate-800">
            {certificateReference(certificate.token)}
          </dd>
        </div>
      </dl>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button className="flex-1" onClick={handleDownload} disabled={download.isPending}>
          <Download size={14} /> {download.isPending ? 'Preparing…' : 'Download PDF'}
        </Button>
        <Link
          to={verifyPath(certificate.token)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <ShieldCheck size={14} /> Verify
        </Link>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          aria-label="Copy verification link"
          title={shareLink}
        >
          {copied === 'yes' ? <Check size={14} className="text-green-600" /> : <Copy size={14} />}
          <span className="sm:sr-only">{copied === 'yes' ? 'Copied' : 'Copy link'}</span>
        </button>
      </div>

      <p className="sr-only" aria-live="polite">
        {copied === 'yes' ? 'Verification link copied.' : ''}
      </p>
      {copied === 'failed' && (
        <p className="break-all text-xs text-slate-600" role="alert">
          Couldn't copy automatically. Verification link: {shareLink}
        </p>
      )}
      {downloadError && (
        <p className="text-xs text-red-600" role="alert">
          {downloadError}
        </p>
      )}
    </Card>
  );
}

function CertificateCardSkeleton() {
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <Skeleton className="h-11 w-11 rounded-lg" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-4 w-3/4" />
        </div>
      </div>
      <Skeleton className="h-20 w-full rounded-lg" />
      <div className="flex gap-2">
        <Skeleton className="h-9 flex-1 rounded-lg" />
        <Skeleton className="h-9 flex-1 rounded-lg" />
      </div>
    </Card>
  );
}
