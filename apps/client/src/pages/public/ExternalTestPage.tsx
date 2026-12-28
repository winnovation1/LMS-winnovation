
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  LoaderCircle,
  Maximize,
  Send,
  ShieldCheck,
} from 'lucide-react';

import {
  getPublicTestInvitation,
  startPublicTestAttempt,
  savePublicTestAnswer,
  submitPublicTestAttempt,
  type PublicTestAttempt,
} from '../../features/test-panel/api';

type Answer = string | string[];
type Answers = Record<string, Answer>;

const hasAnswer = (v: Answer | undefined) =>
  Array.isArray(v) ? v.length > 0 : Boolean(v?.trim());

const timerText = (n: number) =>
  `${String(Math.floor(Math.max(0, n) / 60)).padStart(2, '0')}:${String(
    Math.max(0, n) % 60
  ).padStart(2, '0')}`;

export function ExternalTestPage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [answers, setAnswers] = useState<Answers>({});
  const [index, setIndex] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [submitError, setSubmitError] = useState('');
  const [fullscreenActive, setFullscreenActive] = useState(
    Boolean(document.fullscreenElement)
  );
  const [fullscreenError, setFullscreenError] = useState('');
  const [attemptData, setAttemptData] = useState<PublicTestAttempt | null>(
    null
  );

  const autoSubmit = useRef(false);

  // Load invitation information only. This does not start the test.
  const invitationQuery = useQuery({
    queryKey: ['external-test-invitation', token],
    queryFn: () => getPublicTestInvitation(token),
    enabled: Boolean(token),
    retry: false,
  });

  // Keep fullscreen state synchronized with the browser.
  useEffect(() => {
    const handleFullscreenChange = () => {
      setFullscreenActive(Boolean(document.fullscreenElement));
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);

    return () => {
      document.removeEventListener(
        'fullscreenchange',
        handleFullscreenChange
      );
    };
  }, []);

  // Enter fullscreen before allowing the candidate to start.
  const enterFullscreen = async () => {
    setFullscreenError('');

    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }

      if (!document.fullscreenElement) {
        setFullscreenError(
          'Fullscreen could not be activated. Please try again.'
        );
      }
    } catch {
      setFullscreenError(
        'Your browser could not enter fullscreen. Please allow fullscreen access and try again.'
      );
    }
  };

  // This endpoint creates a new attempt or resumes the existing one.
  const startMutation = useMutation({
    mutationFn: () => startPublicTestAttempt(token),
    onSuccess: (result) => {
      setAttemptData(result);
      setSubmitError('');
      setAnswers(() => {
        const restored: Answers = {};
        result.attempt.answers.forEach((answer) => {
          restored[answer.questionId] = answer.answer;
        });
        return restored;
      });

      setNow(Date.now());
      autoSubmit.current = false;

      qc.setQueryData<PublicTestAttempt>(
        ['external-test-attempt', token],
        result
      );
    },
  });

  const data = attemptData;
  const questions = data?.test.questions ?? [];
  const current = questions[index];

  const seconds = data
    ? Math.max(
        0,
        Math.ceil(
          (new Date(data.attempt.deadlineAt).getTime() - now) / 1000
        )
      )
    : 0;

  const terminal =
    data?.attempt.status === 'submitted' ||
    data?.attempt.status === 'expired';

  // Update the countdown once per second after an attempt starts.
  useEffect(() => {
    if (!data || terminal) return;

    const id = window.setInterval(() => setNow(Date.now()), 1000);

    return () => window.clearInterval(id);
  }, [data?.attempt.id, terminal]);

  const save = useMutation({
    mutationFn: (value: { id: string; answer: Answer }) =>
      savePublicTestAnswer(token, value.id, value.answer),
  });

  const submitMutation = useMutation({
    mutationFn: () => submitPublicTestAttempt(token),
    onSuccess: (result) => {
      setAttemptData(result);

      qc.setQueryData<PublicTestAttempt>(
        ['external-test-attempt', token],
        result
      );

      setSubmitError('');
    },
    onError: (error) =>
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'Submission failed. Please try again.'
      ),
  });

  const answered = useMemo(
    () => questions.filter((question) => hasAnswer(answers[question.id])).length,
    [questions, answers]
  );

  const change = (
    id: string,
    value: Answer,
    immediate = false
  ) => {
    setAnswers((previous) => ({ ...previous, [id]: value }));

    if (immediate) {
      save.mutate({ id, answer: value });
    }
  };

  const doSubmit = async (automatic = false) => {
    if (submitMutation.isPending || terminal || !data) return;

    if (
      !automatic &&
      !window.confirm('Submit your test now? You cannot change answers afterwards.')
    ) {
      return;
    }

    setSubmitError('');

    try {
      for (const question of questions) {
        const answer = answers[question.id];

        if (answer !== undefined) {
          await savePublicTestAnswer(token, question.id, answer);
        }
      }

      await submitMutation.mutateAsync();
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'Could not save your answers. Please try again.'
      );
    }
  };

  // Automatically submit when the backend deadline is reached.
  useEffect(() => {
    if (
      data?.attempt.status === 'in_progress' &&
      seconds === 0 &&
      !autoSubmit.current &&
      !submitMutation.isPending
    ) {
      autoSubmit.current = true;
      void doSubmit(true);
    }
  }, [data?.attempt.status, seconds, submitMutation.isPending]);

  // Initial invitation loading.
  if (invitationQuery.isLoading) {
    return (
      <main className="min-h-screen grid place-items-center bg-slate-50">
        <p className="text-slate-600">
          <LoaderCircle className="inline animate-spin mr-2" />
          Loading test information…
        </p>
      </main>
    );
  }

  if (invitationQuery.isError || !invitationQuery.data) {
    return (
      <main className="min-h-screen grid place-items-center bg-slate-50 p-5">
        <section className="max-w-lg rounded-2xl bg-white border p-7">
          <h1 className="font-bold text-rose-700">
            <AlertCircle className="inline mr-2" />
            Test unavailable
          </h1>

          <p className="mt-3 text-sm text-slate-600">
            {invitationQuery.error instanceof Error
              ? invitationQuery.error.message
              : 'Unable to load this test.'}
          </p>

          <button
            className="mt-5 rounded-lg bg-slate-900 px-4 py-2 text-white"
            onClick={() =>
              navigate(`/test-invitation/${encodeURIComponent(token)}`)
            }
          >
            Back to invitation
          </button>
        </section>
      </main>
    );
  }

  // Pre-start screen: no attempt exists until Start Test is clicked.
  if (!data) {
    const invitation = invitationQuery.data;

    return (
      <main className="min-h-screen grid place-items-center bg-slate-50 p-5">
        <section className="w-full max-w-2xl rounded-2xl border bg-white p-6 shadow-sm sm:p-9">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-600">
            Forge Loom · External Assessment
          </p>

          <h1 className="mt-3 text-2xl font-bold text-slate-900">
            {invitation.test.title}
          </h1>

          {invitation.test.description && (
            <p className="mt-3 text-sm leading-6 text-slate-600">
              {invitation.test.description}
            </p>
          )}

          <div className="mt-6 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs text-slate-500">Duration</p>
              <p className="mt-1 font-semibold text-slate-900">
                {invitation.test.durationMinutes} minutes
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs text-slate-500">Questions</p>
              <p className="mt-1 font-semibold text-slate-900">
                {invitation.test.questionCount}
              </p>
            </div>
          </div>

          {invitation.test.instructions && (
            <div className="mt-6 rounded-xl border p-4">
              <h2 className="font-semibold text-slate-900">
                Test instructions
              </h2>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                {invitation.test.instructions}
              </p>
            </div>
          )}

          <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <h2 className="font-semibold text-amber-900">
              Before you begin
            </h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-800">
              <li>Fullscreen mode is required to start the test.</li>
              <li>Keep this browser window open during the assessment.</li>
              <li>Your timer starts only after you click Start Test.</li>
              <li>Refreshing the page will not create a fresh attempt.</li>
            </ul>
          </div>

          {!fullscreenActive ? (
            <button
              onClick={() => void enterFullscreen()}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700"
            >
              <Maximize size={18} />
              Enter Fullscreen
            </button>
          ) : (
            <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <p className="font-semibold text-emerald-800">
                <CheckCircle2 className="mr-2 inline" size={18} />
                Fullscreen activated
              </p>

              <p className="mt-1 text-sm text-emerald-700">
                You can now start your assessment.
              </p>

              <button
                onClick={() => startMutation.mutate()}
                disabled={startMutation.isPending}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {startMutation.isPending ? (
                  <>
                    <LoaderCircle className="animate-spin" size={18} />
                    Starting test…
                  </>
                ) : (
                  'Start Test'
                )}
              </button>
            </div>
          )}

          {fullscreenError && (
            <p className="mt-3 text-sm text-rose-700">{fullscreenError}</p>
          )}

          {startMutation.isError && (
            <p className="mt-3 text-sm text-rose-700">
              {startMutation.error instanceof Error
                ? startMutation.error.message
                : 'Unable to start the test. Please try again.'}
            </p>
          )}

          {!fullscreenActive && (
            <p className="mt-3 text-center text-xs text-slate-500">
              The Start Test button will become available after fullscreen is activated.
            </p>
          )}
        </section>
      </main>
    );
  }

  if (terminal) {
    return (
      <main className="min-h-screen grid place-items-center bg-slate-50 p-5">
        <section className="max-w-xl rounded-2xl border bg-white p-8 text-center">
          <div className="text-emerald-700">
            <CheckCircle2 size={38} className="mx-auto" />
          </div>

          <h1 className="mt-4 text-2xl font-bold">
            {data.attempt.status === 'submitted'
              ? 'Test submitted successfully'
              : 'Test time expired'}
          </h1>

          <p className="mt-2 text-sm text-slate-600">
            {data.attempt.status === 'submitted'
              ? 'Your answers have been submitted. You may close this page.'
              : 'The allotted time has ended and this attempt is closed.'}
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 pb-10">
      <header className="sticky top-0 z-10 border-b bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-600">
              Forge Loom · External Assessment
            </p>
            <h1 className="font-bold text-slate-900">{data.test.title}</h1>
          </div>

          <div
            className={`flex items-center gap-2 rounded-lg px-3 py-2 font-mono font-bold ${
              seconds <= 300
                ? 'bg-rose-50 text-rose-700'
                : 'bg-slate-100 text-slate-800'
            }`}
          >
            <Clock3 size={17} />
            {timerText(seconds)}
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-5 px-4 py-6 lg:grid-cols-[1fr_270px]">
        <section>
          <div className="mb-3 flex justify-between text-sm text-slate-600">
            <span>
              Question {index + 1} of {questions.length}
            </span>
            <span>{answered} answered</span>
          </div>

          <div className="mb-5 h-2 rounded-full bg-slate-200">
            <div
              className="h-2 rounded-full bg-blue-600"
              style={{
                width: `${
                  questions.length ? (answered / questions.length) * 100 : 0
                }%`,
              }}
            />
          </div>

          {current ? (
            <article className="rounded-2xl border bg-white p-5 sm:p-8">
              <div className="flex justify-between text-xs text-slate-500">
                <b className="text-blue-700">QUESTION {index + 1}</b>
                <span>{current.points} point(s)</span>
              </div>

              <h2 className="mt-4 whitespace-pre-wrap text-lg font-semibold leading-8">
                {current.prompt}
              </h2>

              {current.mediaUrls.map((url) => (
                <a key={url} href={url} target="_blank" rel="noreferrer">
                  <img
                    src={url}
                    alt="Question attachment"
                    className="mt-4 max-h-72 rounded-lg object-contain"
                  />
                </a>
              ))}

              {current.type === 'short_answer' ? (
                <textarea
                  className="mt-6 w-full rounded-xl border p-4 text-sm focus:border-blue-500 focus:outline-none"
                  rows={6}
                  maxLength={10000}
                  placeholder="Type your answer…"
                  value={
                    typeof answers[current.id] === 'string'
                      ? (answers[current.id] as string)
                      : ''
                  }
                  onChange={(event) =>
                    change(current.id, event.target.value)
                  }
                  onBlur={() => {
                    const answer = answers[current.id];
                    if (typeof answer === 'string') {
                      save.mutate({ id: current.id, answer });
                    }
                  }}
                />
              ) : (
                <div className="mt-6 space-y-3">
                  {(current.options ?? []).map((option, i) => {
                    const selected =
                      current.type === 'multiple_choice'
                        ? Array.isArray(answers[current.id]) &&
                          (answers[current.id] as string[]).includes(option)
                        : answers[current.id] === option;

                    return (
                      <label
                        key={i}
                        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${
                          selected
                            ? 'border-blue-500 bg-blue-50'
                            : 'border-slate-200'
                        }`}
                      >
                        <input
                          type={
                            current.type === 'multiple_choice'
                              ? 'checkbox'
                              : 'radio'
                          }
                          name={current.id}
                          checked={selected}
                          onChange={() => {
                            if (current.type === 'multiple_choice') {
                              const previous = Array.isArray(
                                answers[current.id]
                              )
                                ? (answers[current.id] as string[])
                                : [];

                              change(
                                current.id,
                                selected
                                  ? previous.filter((value) => value !== option)
                                  : [...previous, option],
                                true
                              );
                            } else {
                              change(current.id, option, true);
                            }
                          }}
                        />
                        <span className="text-sm">{option}</span>
                      </label>
                    );
                  })}
                </div>
              )}

              <div className="mt-8 flex justify-between border-t pt-5">
                <button
                  disabled={index === 0}
                  onClick={() => setIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border px-4 py-2 disabled:opacity-40"
                >
                  <ChevronLeft size={16} />
                  Previous
                </button>

                <button
                  onClick={() =>
                    setIndex((i) => Math.min(questions.length - 1, i + 1))
                  }
                  disabled={index === questions.length - 1}
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-4 py-2 text-white disabled:opacity-40"
                >
                  Next
                  <ChevronRight size={16} />
                </button>
              </div>
            </article>
          ) : (
            <p className="rounded-xl bg-amber-50 p-5 text-amber-800">
              No questions are available.
            </p>
          )}
        </section>

        <aside className="space-y-4">
          <section className="rounded-2xl border bg-white p-5">
            <h2 className="font-semibold">Question palette</h2>

            <div className="mt-4 grid grid-cols-5 gap-2">
              {questions.map((question, i) => (
                <button
                  key={question.id}
                  onClick={() => setIndex(i)}
                  className={`h-10 rounded-lg border text-sm font-semibold ${
                    index === i
                      ? 'bg-blue-600 text-white border-blue-600'
                      : hasAnswer(answers[question.id])
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-white text-slate-600'
                  }`}
                >
                  {i + 1}
                </button>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border bg-white p-5">
            <h2 className="flex items-center gap-2 font-semibold">
              <ShieldCheck size={18} />
              Before submitting
            </h2>

            <p className="mt-2 text-sm text-slate-600">
              {questions.length - answered} unanswered question(s). Your
              answers are saved as you work.
            </p>

            {save.isError && (
              <p className="mt-2 text-xs text-rose-700">
                An answer could not be saved. Retry before submitting.
              </p>
            )}

            {submitError && (
              <p className="mt-2 text-xs text-rose-700">{submitError}</p>
            )}

            <button
              onClick={() => void doSubmit()}
              disabled={
                submitMutation.isPending ||
                save.isPending ||
                !questions.length
              }
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
            >
              {submitMutation.isPending ? (
                <>
                  <LoaderCircle className="animate-spin" />
                  Submitting…
                </>
              ) : (
                <>
                  Submit test
                  <Send size={16} />
                </>
              )}
            </button>
          </section>
        </aside>
      </div>
    </main>
  );
}
