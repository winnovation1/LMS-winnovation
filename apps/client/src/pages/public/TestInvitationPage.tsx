import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2, Clock3, FileCheck2, LoaderCircle, MailCheck, ShieldCheck } from 'lucide-react';
import { acceptPublicTestInvitation, getPublicTestInvitation, startPublicTestAttempt } from '../../features/test-panel/api';

export function TestInvitationPage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const invitationQuery = useQuery({
    queryKey: ['public-test-invitation', token],
    queryFn: () => getPublicTestInvitation(token),
    enabled: Boolean(token),
    retry: false,
  });
  const acceptMutation = useMutation({
    mutationFn: () => acceptPublicTestInvitation(token),
    onSuccess: (invitation) => queryClient.setQueryData(['public-test-invitation', token], invitation),
  });
  const startMutation = useMutation({
    mutationFn: () => startPublicTestAttempt(token),
    onSuccess: () => navigate(`/external-test/${encodeURIComponent(token)}`),
  });
  const invitation = invitationQuery.data;
  const accepted = invitation?.status === 'accepted';

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <section className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/5">
        <header className="bg-slate-950 px-7 py-7 text-white">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-300">Forge Loom · Industry Readiness</p>
          <h1 className="mt-3 text-2xl font-bold">Test invitation</h1>
          <p className="mt-2 text-sm text-slate-300">Review your assessment invitation and confirm access to your email address.</p>
        </header>
        <div className="p-7">
          {invitationQuery.isLoading && <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500"><LoaderCircle className="animate-spin" size={18} /> Loading invitation…</div>}
          {invitationQuery.isError && <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"><div className="flex items-center gap-2 font-semibold"><AlertCircle size={18} /> Invitation unavailable</div><p className="mt-2">{invitationQuery.error instanceof Error ? invitationQuery.error.message : 'This invitation link is invalid or has expired.'}</p><p className="mt-2 text-xs">Please contact the person who sent the invitation and request a new link.</p></div>}
          {invitation && <>
            <div className="flex items-start gap-3 rounded-xl bg-blue-50 p-4"><span className="rounded-lg bg-white p-2 text-blue-600"><MailCheck size={20} /></span><div><p className="font-semibold text-slate-900">Hello, {invitation.candidateName}</p><p className="mt-1 text-sm text-slate-600">This invitation was sent to <strong>{invitation.candidateEmailMasked}</strong>.</p></div></div>
            <div className="mt-5 rounded-xl border border-slate-200 p-5">
              <h2 className="text-xl font-bold text-slate-900">{invitation.test.title}</h2>
              {invitation.test.description && <p className="mt-2 text-sm leading-6 text-slate-600">{invitation.test.description}</p>}
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Duration</p><p className="mt-1 font-semibold text-slate-900">{invitation.test.durationMinutes} minutes</p></div>
                <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Questions</p><p className="mt-1 font-semibold text-slate-900">{invitation.test.questionCount}</p></div>
              </div>
              {invitation.test.instructions && <div className="mt-4"><h3 className="text-sm font-semibold text-slate-800">Instructions</h3><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-600">{invitation.test.instructions}</p></div>}
              <p className="mt-4 flex items-center gap-2 text-xs text-slate-500"><Clock3 size={14} /> Invitation expires {new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(invitation.expiresAt))}</p>
            </div>
            {accepted ? <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4"><div className="flex items-center gap-2 font-semibold text-emerald-800"><CheckCircle2 size={19} /> Invitation accepted and email verified</div><p className="mt-2 text-sm leading-6 text-emerald-800">Your invitation is confirmed. You can start your assessment when ready. You do not need a Forge Loom Student account.</p>{startMutation.isError && <p role="alert" className="mt-3 text-sm text-rose-700">{startMutation.error instanceof Error ? startMutation.error.message : "Could not start the test."}</p>}<button type="button" onClick={() => startMutation.mutate()} disabled={startMutation.isPending} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{startMutation.isPending ? "Preparing test…" : "Start test"} <ArrowRight size={17} /></button></div> : <>
              <div className="mt-5 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600"><div className="flex items-center gap-2 font-semibold text-slate-800"><ShieldCheck size={17} /> Secure, personal invitation</div><p className="mt-1">Clicking the button confirms that you can access the email inbox this invitation was sent to. Do not share or forward this private link.</p></div>
              {acceptMutation.isError && <p role="alert" className="mt-4 text-sm text-rose-700">{acceptMutation.error instanceof Error ? acceptMutation.error.message : 'Could not accept invitation.'}</p>}
              <button type="button" onClick={() => acceptMutation.mutate()} disabled={acceptMutation.isPending} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60">{acceptMutation.isPending ? <><LoaderCircle size={17} className="animate-spin" /> Confirming…</> : <>Verify email & accept invitation <ArrowRight size={17} /></>}</button>
            </>}
            <p className="mt-5 flex items-center justify-center gap-2 text-xs text-slate-400"><FileCheck2 size={13} /> This invitation does not create a full Student account.</p>
          </>}
        </div>
      </section>
    </main>
  );
}
