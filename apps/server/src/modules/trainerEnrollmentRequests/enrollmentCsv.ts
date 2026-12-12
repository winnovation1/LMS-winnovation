import { parse } from 'csv-parse/sync';
import { z } from 'zod';

export const MAX_ENROLLMENT_CSV_ROWS = 500;
export const MAX_ENROLLMENT_CSV_BYTES = 2 * 1024 * 1024;

export interface EnrollmentCsvRow {
  rowNumber: number;
  email: string;
  validEmail: boolean;
  duplicate: boolean;
}

export function parseEnrollmentCsv(buffer: Buffer): EnrollmentCsvRow[] {
  if (buffer.length > MAX_ENROLLMENT_CSV_BYTES) {
    throw new Error(`CSV must be no larger than ${MAX_ENROLLMENT_CSV_BYTES} bytes`);
  }

  let records: string[][];
  try {
    records = parse(buffer.toString('utf8'), {
      bom: true,
      trim: true,
      skip_empty_lines: false,
      relax_column_count: false,
    }) as string[][];
  } catch {
    throw new Error('CSV is malformed or could not be read');
  }

  const rows = records.filter((record) => record.some((cell) => String(cell).trim().length > 0));

  if (rows.length === 0) {
    throw new Error('CSV is empty');
  }

  const header = String(rows[0]?.[0] ?? '')
    .trim()
    .toLowerCase();
  if (header !== 'studentemail' && header !== 'email') {
    throw new Error('CSV header must be "studentEmail"');
  }

  if (rows.length > 1 + MAX_ENROLLMENT_CSV_ROWS) {
    throw new Error(`CSV may contain at most ${MAX_ENROLLMENT_CSV_ROWS} student rows`);
  }

  const dataRows = rows.slice(1);
  const emailCounts = new Map<string, number>();
  const parsed = dataRows.map((record, index) => {
    const email = String(record[0] ?? '')
      .trim()
      .toLowerCase();
    if (record.length !== 1) {
      return {
        rowNumber: index + 2,
        email,
        validEmail: false,
        duplicate: false,
      };
    }

    const validEmail = z.string().email().safeParse(email).success;
    if (validEmail) {
      emailCounts.set(email, (emailCounts.get(email) ?? 0) + 1);
    }
    return {
      rowNumber: index + 2,
      email,
      validEmail,
      duplicate: false,
    };
  });

  return parsed.map((row) => ({
    ...row,
    duplicate: row.validEmail && (emailCounts.get(row.email) ?? 0) > 1,
  }));
}
