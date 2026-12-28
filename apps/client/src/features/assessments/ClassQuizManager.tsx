import { useState, type FormEvent } from 'react';
import type { AssessmentDto, CourseSessionDto } from '@forge-loom/shared-types';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { useAssessmentSubmissions } from '../batches/api';
import { errorText } from '../batches/errorText';
import { usePublishClassQuiz } from '../trainer/hooks';

interface ClassQuizManagerProps {
  courseId: string;
  session: CourseSessionDto;
  assessment?: AssessmentDto;
}

interface QuestionDraft {
  prompt: string;
  options: [string, string, string, string];
  correctOption: number;
}

function emptyQuestions(): QuestionDraft[] {
  return Array.from({ length: 5 }, () => ({
    prompt: '',
    options: ['', '', '', ''],
    correctOption: 0,
  }));
}

export function ClassQuizManager({
  courseId,
  session,
  assessment,
}: ClassQuizManagerProps) {
  const publishQuiz = usePublishClassQuiz(courseId);
  const { data: submissions = [], isLoading: resultsLoading } = useAssessmentSubmissions(
    assessment?.id ?? null
  );
  const [dialog, setDialog] = useState<'create' | 'results' | null>(null);
  const [questions, setQuestions] = useState(emptyQuestions);
  const [title, setTitle] = useState(
    `${session.title?.trim() || `Day ${session.dayNumber}`} Daily Quiz`
  );
  const [instructions, setInstructions] = useState('');
  const [error, setError] = useState('');
  const canPublish =
    session.status !== 'cancelled' &&
    Boolean(session.endsAt) &&
    new Date(session.endsAt ?? 0).getTime() <= Date.now();

  function updateQuestion(
    questionIndex: number,
    update: (question: QuestionDraft) => QuestionDraft
  ) {
    setQuestions((current) =>
      current.map((question, index) => index === questionIndex ? update(question) : question)
    );
  }

  async function handlePublish(event: FormEvent) {
    event.preventDefault();
    setError('');
    try {
      await publishQuiz.mutateAsync({
        sessionId: session.id,
        title: title.trim(),
        instructions: instructions.trim() || null,
        questions,
      });
      setDialog(null);
    } catch (publishError) {
      setError(errorText(publishError, 'The class quiz could not be published.'));
    }
  }

  return (
    <>
      {assessment ? (
        <Button variant="secondary" onClick={() => setDialog('results')}>
          Quiz results
        </Button>
      ) : (
        <Button
          variant="secondary"
          disabled={!canPublish}
          title={!session.endsAt ? 'This class needs an end time before it can have a quiz.' : undefined}
          onClick={() => {
            setQuestions(emptyQuestions());
            setTitle(`${session.title?.trim() || `Day ${session.dayNumber}`} Daily Quiz`);
            setInstructions('');
            setError('');
            setDialog('create');
          }}
        >
          Publish 5-question quiz
        </Button>
      )}

      <Modal
        open={dialog === 'create'}
        onClose={() => {
          if (!publishQuiz.isPending) setDialog(null);
        }}
        size="xl"
      >
        <form onSubmit={handlePublish} className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Publish quiz · Day {session.dayNumber}
            </h2>
            <p className="text-xs text-slate-500">
              Linked to this class. Students can attempt it once after publication.
            </p>
          </div>
          <Input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
            minLength={2}
            maxLength={160}
            placeholder="Quiz title"
            aria-label="Quiz title"
          />
          <textarea
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
            rows={2}
            maxLength={5000}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            placeholder="Instructions (optional)"
            aria-label="Quiz instructions"
          />
          <div className="max-h-[52vh] space-y-4 overflow-y-auto pr-1">
            {questions.map((question, questionIndex) => (
              <fieldset key={questionIndex} className="space-y-2 rounded-xl border border-slate-200 p-3">
                <legend className="px-1 text-sm font-semibold text-slate-800">
                  Question {questionIndex + 1}
                </legend>
                <textarea
                  value={question.prompt}
                  onChange={(event) =>
                    updateQuestion(questionIndex, (current) => ({
                      ...current,
                      prompt: event.target.value,
                    }))
                  }
                  required
                  maxLength={1000}
                  rows={2}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  placeholder="Question"
                />
                <div className="grid gap-2 sm:grid-cols-2">
                  {question.options.map((option, optionIndex) => (
                    <label key={optionIndex} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name={`correct-${questionIndex}`}
                        checked={question.correctOption === optionIndex}
                        onChange={() =>
                          updateQuestion(questionIndex, (current) => ({
                            ...current,
                            correctOption: optionIndex,
                          }))
                        }
                        aria-label={`Option ${optionIndex + 1} is correct`}
                      />
                      <Input
                        value={option}
                        onChange={(event) =>
                          updateQuestion(questionIndex, (current) => {
                            const nextOptions: QuestionDraft['options'] = [
                              current.options[0],
                              current.options[1],
                              current.options[2],
                              current.options[3],
                            ];
                            nextOptions[optionIndex] = event.target.value;
                            return { ...current, options: nextOptions };
                          })
                        }
                        required
                        maxLength={500}
                        placeholder={`Option ${optionIndex + 1}`}
                        aria-label={`Question ${questionIndex + 1}, option ${optionIndex + 1}`}
                      />
                    </label>
                  ))}
                </div>
                <p className="text-xs text-slate-500">Select the radio button beside the correct answer.</p>
              </fieldset>
            ))}
          </div>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={publishQuiz.isPending}>
              {publishQuiz.isPending ? 'Publishing…' : 'Publish quiz'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={dialog === 'results'} onClose={() => setDialog(null)} size="lg">
        <div className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Quiz results</h2>
            <p className="text-xs text-slate-500">{assessment?.title}</p>
          </div>
          {resultsLoading ? (
            <p className="py-4 text-center text-sm text-slate-500">Loading results…</p>
          ) : submissions.length === 0 ? (
            <p className="py-4 text-center text-sm text-slate-500">No students have submitted this quiz yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {submissions.map((submission) => (
                <div key={submission.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-medium text-slate-800">{submission.studentName}</p>
                    <p className="text-xs text-slate-500">{submission.studentEmail}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-slate-800">{submission.score ?? 0}/5</p>
                    <p className="text-xs text-slate-500">
                      {new Date(submission.submittedAt).toLocaleString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-end">
            <Button variant="secondary" onClick={() => setDialog(null)}>Close</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
