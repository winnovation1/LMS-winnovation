import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { CheckCircle2, ExternalLink, RefreshCw, ShieldAlert, WifiOff } from 'lucide-react';
import type { CertificateVerificationDto } from '@forge-loom/shared-types';
import { apiRequest } from '../../lib/apiClient';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import {
  certificateReference,
  formatIssueDate,
  verificationProblem,
} from '../../features/certificates/verifyLinks';

// Public, read-only page opened from a certificate's QR code. It only reads
// GET /api/certificates/verify/:token (rate limited server-side). An unknown
// token is answered with { valid: false }; any thrown error means the check
// itself failed, which is shown as such — never as "not found".
export function VerifyCertificatePage() {
  const { token = '' } = useParams<{ token: string }>();
  const { data, isLoading, error, refetch, isRefetching } = useQuery({
    queryKey: ['verify-certificate', token],
    queryFn: () =>
      apiRequest<CertificateVerificationDto>(
        `/api/certificates/verify/${encodeURIComponent(token)}`
      ),
    enabled: Boolean(token),
    retry: false,
  });

  let body: ReactNode;
  if (!token) {
    body = <NotFound />;
  } else if (isLoading) {
    body = <LoadingState />;
  } else if (error) {
    const problem = verificationProblem(error);
    body = (
      <StateMessage
        icon={<WifiOff size={28} />}
        tone="amber"
        title="We couldn’t check this certificate"
        text={
          problem === 'rate-limited'
            ? 'Too many verification requests were made just now. Please wait a minute and try again.'
            : 'The verification service could not be reached. Check your connection and try again.'
        }
      >
        <Button
          variant="secondary"
          className="mt-5"
          onClick={() => void refetch()}
          disabled={isRefetching}
        >
          <RefreshCw size={14} className={isRefetching ? 'animate-spin' : ''} />
          {isRefetching ? 'Checking…' : 'Try again'}
        </Button>
      </StateMessage>
    );
  } else if (data?.valid) {
    body = <Verified data={data} reference={certificateReference(token)} token={token} />;
  } else {
    body = <NotFound />;
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-b from-[#F8FBFE] to-[#EEF4FF] px-4 py-10">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#E4E9F2] bg-white shadow-sm">
        <div className="h-1.5 bg-gradient-to-r from-[#0460FF] via-[#1A4FB8] to-[#F7931E]" />
        <div className="px-6 pb-7 pt-6 sm:px-8">
          <div className="mb-5 flex items-center justify-center gap-2">
            <svg className="h-6 w-7" viewBox="0 0 40 28" fill="none" aria-hidden="true">
              <path d="M2 20 C 12 17, 21 8, 32 2" stroke="#F7931E" strokeWidth="2.8" strokeLinecap="round" />
              <path d="M1 26 C 13 23, 24 12, 37 5" stroke="#1A4FB8" strokeWidth="2.8" strokeLinecap="round" />
            </svg>
            <span className="text-lg font-bold tracking-tight text-[#1A4FB8]">
              Win<span className="text-[#F7931E]">Novation</span>
            </span>
            <span className="ml-1 border-l border-slate-200 pl-2.5 text-xs font-medium text-slate-500">
              Certificate verification
            </span>
          </div>
          {body}
        </div>
      </div>
    </main>
  );
}

function Verified({
  data,
  reference,
  token,
}: {
  data: CertificateVerificationDto;
  reference: string;
  token: string;
}) {
  const issuedDate = data.issuedAt ? new Date(data.issuedAt) : null;
  const linkedInUrl =
    data.courseTitle && issuedDate
      ? `https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME&name=${encodeURIComponent(
          data.courseTitle
        )}&organizationName=${encodeURIComponent(
          data.issuingBody || 'Winnovation'
        )}&issueYear=${issuedDate.getFullYear()}&issueMonth=${
          issuedDate.getMonth() + 1
        }&certUrl=${encodeURIComponent(window.location.href)}&certId=${encodeURIComponent(
          reference || token
        )}`
      : null;

  const rows: [string, string][] = [
    ['Awarded to', data.studentName ?? ''],
    ['Course', data.courseTitle ?? ''],
    ['Issued by', data.issuingBody ?? 'Winnovation'],
    ['Date of issue', data.issuedAt ? formatIssueDate(String(data.issuedAt)) : ''],
    ['Reference', reference],
  ];
  return (
    <div className="text-center" role="status">
      <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-green-50 text-green-600 ring-8 ring-green-50/50">
        <CheckCircle2 size={28} />
      </div>
      <h1 className="text-lg font-semibold text-slate-900">Certificate verified</h1>
      <p className="mb-5 mt-1 text-sm text-slate-500">
        This is a genuine certificate of completion
        {data.issuingBody ? ` issued by ${data.issuingBody}` : ''}.
      </p>
      <dl className="divide-y divide-slate-100 rounded-xl border border-[#E4E9F2] text-left text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5 px-4 py-2.5 sm:flex-row sm:gap-4">
            <dt className="shrink-0 text-slate-500 sm:w-28">{label}</dt>
            <dd
              className={`min-w-0 break-words font-medium text-slate-900 ${
                label === 'Reference' ? 'font-mono text-xs leading-5' : ''
              }`}
            >
              {value || '—'}
            </dd>
          </div>
        ))}
      </dl>
      {linkedInUrl && (
        <a
          href={linkedInUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0460FF] px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#1A4FB8]"
        >
          Add to LinkedIn Profile <ExternalLink size={14} />
        </a>
      )}
    </div>
  );
}

function NotFound() {
  return (
    <StateMessage
      icon={<ShieldAlert size={28} />}
      tone="red"
      title="Certificate not found"
      text="This verification link doesn’t match any certificate. Check that the full link or QR code was used."
    />
  );
}

function LoadingState() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Checking certificate">
      <Skeleton className="mx-auto h-14 w-14 rounded-full" />
      <Skeleton className="mx-auto h-5 w-48" />
      <Skeleton className="mx-auto h-4 w-64" />
      <Skeleton className="h-40 w-full rounded-xl" />
    </div>
  );
}

function StateMessage({
  icon,
  tone,
  title,
  text,
  children,
}: {
  icon: ReactNode;
  tone: 'red' | 'amber';
  title: string;
  text: string;
  children?: ReactNode;
}) {
  const toneClass = tone === 'red' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-600';
  return (
    <div className="text-center" role={tone === 'red' ? 'status' : 'alert'}>
      <div
        className={`mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full ${toneClass}`}
      >
        {icon}
      </div>
      <h1 className="text-lg font-semibold text-slate-900">{title}</h1>
      <p className="mt-1 text-sm text-slate-500">{text}</p>
      {children}
    </div>
  );
}
