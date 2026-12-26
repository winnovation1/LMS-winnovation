import { describe, expect, it } from 'vitest';
import { parseQuestionText } from './questionImport';

describe('parseQuestionText', () => {
  it('extracts numbered multiple-choice questions and an answer key', () => {
    const questions = parseQuestionText(`\n1. Which data structure follows FIFO?\nA. Stack\nB. Queue\nC. Tree\nD. Graph\n\n2) What is the time complexity of binary search?\nA) O(n)\nB) O(log n)\nC) O(n log n)\nD) O(1)\n\nAnswer Key:\n1. B\n2. B`);

    expect(questions).toHaveLength(2);
    expect(questions[0]?.prompt).toContain('FIFO');
    expect(questions[0]?.type).toBe('single_choice');
    expect(questions[0]?.options).toEqual(['Stack', 'Queue', 'Tree', 'Graph']);
    expect(questions[0]?.correctAnswer).toBe('Queue');
    expect(questions[1]?.correctAnswer).toBe('O(log n)');
  });


  it('recognizes multiple correct options from an answer key', () => {
    const questions = parseQuestionText('1. Which are primitive types?\nA. int\nB. class\nC. boolean\nD. string\n\nAnswer Key:\n1. A, C');
    expect(questions[0]?.type).toBe('multiple_choice');
    expect(questions[0]?.correctAnswer).toEqual(['int', 'boolean']);
  });

  it('creates editable short-answer drafts when the source has no options', () => {
    const questions = parseQuestionText('1. Explain polymorphism in object-oriented programming.');
    expect(questions).toHaveLength(1);
    expect(questions[0]?.type).toBe('short_answer');
    expect(questions[0]?.correctAnswer).toBeNull();
  });

  it('uses paragraphs as drafts when questions are not numbered', () => {
    const questions = parseQuestionText('Describe encapsulation.\n\nExplain inheritance.');
    expect(questions).toHaveLength(2);
    expect(questions.map((question) => question.prompt)).toEqual(['Describe encapsulation.', 'Explain inheritance.']);
  });
});
