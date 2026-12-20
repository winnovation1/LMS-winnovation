export interface QuizAnswerKey {
  correctOption: number;
}

export function scoreQuiz(
  questions: readonly QuizAnswerKey[],
  answers: readonly number[],
  maxScore: number
): number {
  if (questions.length !== 5 || answers.length !== 5) {
    throw new Error('A quiz requires exactly five questions and answers');
  }
  const correct = questions.reduce(
    (count, question, index) => count + (question.correctOption === answers[index] ? 1 : 0),
    0
  );
  return Math.round((correct / questions.length) * maxScore);
}
