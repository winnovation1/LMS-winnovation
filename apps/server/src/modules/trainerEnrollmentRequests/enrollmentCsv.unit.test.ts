import { describe, expect, it } from 'vitest';
import { MAX_ENROLLMENT_CSV_ROWS, parseEnrollmentCsv } from './enrollmentCsv.js';

describe('parseEnrollmentCsv', () => {
  it('normalizes emails and marks duplicate rows', () => {
    const rows = parseEnrollmentCsv(
      Buffer.from('studentEmail\nStudent.One@example.com\nstudent.one@example.com\n')
    );

    expect(rows).toEqual([
      {
        rowNumber: 2,
        email: 'student.one@example.com',
        validEmail: true,
        duplicate: true,
      },
      {
        rowNumber: 3,
        email: 'student.one@example.com',
        validEmail: true,
        duplicate: true,
      },
    ]);
  });

  it('reports invalid email values without throwing', () => {
    const rows = parseEnrollmentCsv(Buffer.from('email\nnot-an-email\n'));

    expect(rows[0]).toMatchObject({
      rowNumber: 2,
      email: 'not-an-email',
      validEmail: false,
      duplicate: false,
    });
  });

  it('rejects a missing or wrong header', () => {
    expect(() => parseEnrollmentCsv(Buffer.from('name\nStudent One\n'))).toThrow(
      'CSV header must be "studentEmail"'
    );
  });

  it('rejects malformed CSV and row-count overflow', () => {
    expect(() => parseEnrollmentCsv(Buffer.from('studentEmail\n"a\n'))).toThrow('CSV is malformed');

    const overflow = [
      'studentEmail',
      ...Array.from(
        { length: MAX_ENROLLMENT_CSV_ROWS + 1 },
        (_, index) => `student${index}@example.com`
      ),
    ].join('\n');
    expect(() => parseEnrollmentCsv(Buffer.from(overflow))).toThrow('at most 500');
  });
});
