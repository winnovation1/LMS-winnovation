import { useState, type FormEvent } from 'react';
import type { StudentAssessmentDto } from '@forge-loom/shared-types';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { useSubmitAssessment } from '../batches/api';
import { errorText } from '../batches/errorText';

interface ClassQuizAttemptProps {
  assessment: StudentAssessmentDto | null;
  onClose: () => void;
}

export function ClassQuizAttempt({ assessment, onClose }: ClassQuizAttemptProps) {
  const submit = useSubmitAssessment();
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [score, setScore] = useState<number | null>(null);
  const [error, setError] = useState('');
  const questions = assessment?.questions ?? [];

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!assessment || questions.length !== 5) return;
    setError('');
    const selectedAnswers: number[] = [];
    for (const question of questions) {
      const selected = answers[question.position];
      if (selected === undefined) {
        setError('Select one answer for every question before submitting.');
        return;
      }
      selectedAnswers.push(selected);
    }

    try {
      const result = await submit.mutateAsync({
        assessmentId: assessment.id,
        answers: selectedAnswers,
      });
      setScore(result.submission.score);
    } catch (submitError) {
      setError(errorText(submitError, "Your quiz couldn't be submitted."));
    }
  }

  return (
    <Modal open={Boolean(assessment)} onClose={onClose} size="lg">
      {assessment && (
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{assessment.title}</h2>
            <p className="text-xs text-slate-500">{assessment.courseTitle} · 5 questions</p>
            {assessment.instructions && (
              <p className="mt-2 whitespace-pre-line text-sm text-slate-600">
                {assessment.instructions}
              </p>
            )}
          </div>

          {score !== null ? (
            <div className="rounded-xl bg-emerald-50 p-4 text-center">
              <p className="text-sm font-medium text-emerald-900">Quiz submitted</p>
              <p className="mt-1 text-2xl font-bold text-emerald-700">{score}/{assessment.maxScore}</p>
            </div>
          ) : questions.map((question) => (
            <fieldset key={question.id} className="space-y-2">
              <legend className="text-sm font-semibold text-slate-800">
                {question.position}. {question.prompt}
              </legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {question.options.map((option, optionIndex) => (
                  <label
                    key={`${question.id}-${optionIndex}`}
                    className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm ${
                      answers[question.position] === optionIndex
                        ? 'border-blue-500 bg-blue-50 text-blue-900'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`question-${question.id}`}
                      value={optionIndex}
                      checked={answers[question.position] === optionIndex}
                      onChange={() =>
                        setAnswers((current) => ({
                          ...current,
                          [question.position]: optionIndex,
                        }))
                      }
                      className="mt-0.5"
                    />
                    <span>{option}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              {score === null ? 'Close' : 'Done'}
            </Button>
            {score === null && (
              <Button
                type="submit"
                disabled={submit.isPending || questions.length !== 5 || Object.keys(answers).length !== 5}
              >
                {submit.isPending ? 'Submitting…' : 'Submit quiz'}
              </Button>
            )}
          </div>
        </form>
      )}
    </Modal>
  );
}
