export interface AttendanceRosterStudent {
  name: string;
  email: string;
  team: string;
}

export interface AttendanceImportResult {
  updates: Record<string, boolean>;
  matchedCount: number;
  unmatched: string[];
  totalRows: number;
}

const EMAIL_KEYS = ['email', 'studentemail', 'mail', 'emailaddress'];
const NAME_KEYS = ['name', 'studentname', 'student', 'fullname'];
const STATUS_KEYS = ['status', 'attendance', 'attendancestatus', 'present', 'marked'];

const PRESENT_VALUES = new Set(['present', 'p', 'yes', 'y', 'true', '1', 'attended']);
const ABSENT_VALUES = new Set(['absent', 'a', 'no', 'n', 'false', '0', 'missed']);

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function pickCell(row: Record<string, unknown>, candidates: string[]): unknown {
  const normalizedEntries = Object.entries(row).map(([k, v]) => [normalizeKey(k), v] as const);
  for (const candidate of candidates) {
    const found = normalizedEntries.find(([k]) => k === candidate);
    if (found && String(found[1] ?? '').trim() !== '') {
      return found[1];
    }
  }
  return undefined;
}

export function parseAttendanceStatusValue(raw: unknown): boolean | null {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') {
    if (raw === 1) return true;
    if (raw === 0) return false;
    return null;
  }
  const normalized = String(raw ?? '').trim().toLowerCase();
  if (!normalized) return null;
  if (PRESENT_VALUES.has(normalized)) return true;
  if (ABSENT_VALUES.has(normalized)) return false;
  return null;
}

/**
 * Parses an uploaded Excel (.xlsx/.xls) or CSV buffer and matches rows against the roster
 * by email first, then student name.
 */
export async function parseAttendanceSpreadsheet(
  buffer: ArrayBuffer,
  roster: AttendanceRosterStudent[]
): Promise<AttendanceImportResult> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return { updates: {}, matchedCount: 0, unmatched: [], totalRows: 0 };
  }

  const sheet = workbook.Sheets[firstSheetName];
  if (!sheet) {
    return { updates: {}, matchedCount: 0, unmatched: [], totalRows: 0 };
  }
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const emailToRosterEmail = new Map<string, string>();
  const nameToRosterEmail = new Map<string, string>();
  for (const student of roster) {
    emailToRosterEmail.set(student.email.trim().toLowerCase(), student.email);
    nameToRosterEmail.set(student.name.trim().toLowerCase(), student.email);
  }

  const updates: Record<string, boolean> = {};
  const unmatched: string[] = [];
  let matchedCount = 0;
  let totalRows = 0;

  for (const row of rows) {
    const rawEmail = String(pickCell(row, EMAIL_KEYS) ?? '').trim();
    const rawName = String(pickCell(row, NAME_KEYS) ?? '').trim();
    const rawStatus = pickCell(row, STATUS_KEYS);

    if (!rawEmail && !rawName && rawStatus === undefined) {
      continue;
    }
    totalRows += 1;

    const parsedStatus = parseAttendanceStatusValue(rawStatus);
    const targetEmail =
      (rawEmail ? emailToRosterEmail.get(rawEmail.toLowerCase()) : undefined) ??
      (rawName ? nameToRosterEmail.get(rawName.toLowerCase()) : undefined);

    if (!targetEmail) {
      unmatched.push(rawEmail || rawName || `Row ${totalRows}`);
      continue;
    }

    if (parsedStatus === null) {
      unmatched.push(`${targetEmail} (invalid status)`);
      continue;
    }

    updates[targetEmail] = parsedStatus;
    matchedCount += 1;
  }

  return { updates, matchedCount, unmatched, totalRows };
}

/**
 * Reconstructs saved attendance flags from a session note formatted as:
 * "Attendance: Name (email) [Present|Absent], ..."
 */
export function parseSavedAttendanceNote(note?: string): Record<string, boolean> {
  if (!note || !note.includes('Attendance:')) return {};
  const map: Record<string, boolean> = {};
  const pattern = /\(([^()]+)\)\s*\[(Present|Absent)\]/gi;
  let match: RegExpExecArray | null = pattern.exec(note);
  while (match !== null) {
    const email = match[1]?.trim();
    const statusText = match[2]?.toLowerCase();
    if (email && statusText) {
      map[email] = statusText === 'present';
    }
    match = pattern.exec(note);
  }
  return map;
}

/** Exports arbitrary row objects to an Excel (.xlsx) workbook using lazy-loaded SheetJS. */
export async function exportRowsToExcel(
  rows: Record<string, unknown>[],
  sheetName: string,
  filename: string
): Promise<void> {
  const XLSX = await import('xlsx');
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  XLSX.writeFile(workbook, filename);
}

/** Downloads a ready-to-fill Excel (.xlsx) attendance sheet pre-populated with the roster. */
export async function downloadAttendanceTemplate(
  roster: AttendanceRosterStudent[],
  sessionTitle?: string
): Promise<void> {
  const rows = roster.map((student) => ({
    Email: student.email,
    Name: student.name,
    Team: student.team,
    Status: 'Present',
  }));

  const slug = (sessionTitle ?? 'session')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 32);

  await exportRowsToExcel(rows, 'Attendance', `attendance-${slug || 'session'}.xlsx`);
}
