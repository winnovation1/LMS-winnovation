import type { CohortMemberImportRow } from '@forge-loom/shared-types';
import { exportRowsToExcel } from '../../lib/attendanceImport';

const EMAIL_KEYS = ['email', 'emailaddress', 'mail', 'gmail', 'studentemail', 'emailid'];
const NAME_KEYS = ['name', 'fullname', 'studentname', 'student'];

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export interface ParsedStudentSheet {
  rows: CohortMemberImportRow[];
  skipped: number;
}

/** Reads name + email rows from the first sheet of an .xlsx/.xls/.csv file. */
export async function parseStudentSheet(file: File): Promise<ParsedStudentSheet> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  const sheet = sheetName ? workbook.Sheets[sheetName] : undefined;
  if (!sheet) return { rows: [], skipped: 0 };

  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  const rows: CohortMemberImportRow[] = [];
  let skipped = 0;
  for (const record of raw) {
    const entries = Object.entries(record).map(([k, v]) => [normalizeKey(k), String(v ?? '').trim()] as const);
    const email = EMAIL_KEYS.map((k) => entries.find(([key]) => key === k)?.[1]).find(Boolean) ?? '';
    const name = NAME_KEYS.map((k) => entries.find(([key]) => key === k)?.[1]).find(Boolean) ?? '';
    if (!email && !name) continue;
    if (!email) {
      skipped += 1;
      continue;
    }
    rows.push({ email, name: name || undefined });
  }
  return { rows, skipped };
}

export function downloadStudentTemplate(): Promise<void> {
  return exportRowsToExcel(
    [
      { name: 'Student A', email: 'student.a@gmail.com' },
      { name: 'Student B', email: 'student.b@gmail.com' },
    ],
    'Students',
    'batch-students-template.xlsx'
  );
}
