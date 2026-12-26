import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { QuestionType } from './api';

export interface ImportedQuestionDraft {
  prompt: string;
  type: QuestionType;
  options: string[];
  correctAnswer: string | string[] | null;
  explanation: string;
  points: number;
  mediaUrls: string[];
}

export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;

export function downloadQuestionTemplate(): void {
  const rows = [
    ['Question', 'Type', 'Option A', 'Option B', 'Option C', 'Option D', 'Correct Answer', 'Marks', 'Explanation'],
    ['Which data structure follows FIFO?', 'single_choice', 'Stack', 'Queue', 'Tree', 'Graph', 'B', '1', 'A queue follows first-in, first-out order.'],
    ['Which are primitive types?', 'multiple_choice', 'int', 'class', 'boolean', 'string', 'A,C', '2', 'Select all correct options.'],
    ['Explain encapsulation.', 'short_answer', '', '', '', '', 'Bundling data and methods inside a class.', '5', ''],
  ];
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Questions');
  XLSX.writeFile(workbook, 'test-panel-question-template.xlsx');
}

function cleanText(value: unknown): string {
  return String(value ?? '').replace(/\r/g, '').trim();
}

function normalizeHeader(value: unknown): string {
  return cleanText(value).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function resolveAnswer(value: string, options: string[], multiple: boolean): string | string[] | null {
  if (!value.trim()) return null;
  const tokens = multiple
    ? value.split(/[;,|]+/).map((item) => item.trim()).filter(Boolean)
    : [value.trim()];
  const resolved = tokens.map((token) => {
    const label = token.match(/^(?:option\s*)?\(?([a-h])\)?[.)]?$/i)?.[1]?.toUpperCase();
    if (label) {
      const index = label.charCodeAt(0) - 65;
      return options[index] ?? null;
    }
    return options.find((option) => option.toLowerCase() === token.toLowerCase()) ?? null;
  }).filter((item): item is string => Boolean(item));
  if (resolved.length === 0) return null;
  return multiple ? [...new Set(resolved)] : (resolved[0] ?? null);
}

function extractAnswerKey(text: string): { questionText: string; answerKey: Map<number, string> } {
  const lines = text.split('\n');
  const answerStart = lines.findIndex((line) => /^\s*(?:answer\s*key|answers)\s*:?\s*$/i.test(line));
  if (answerStart < 0) return { questionText: text, answerKey: new Map() };
  const answerKey = new Map<number, string>();
  for (const line of lines.slice(answerStart + 1)) {
    const match = line.match(/^\s*(\d{1,3})\s*[).:\-]\s*([A-H](?:\s*[,|;]\s*[A-H])*)\s*$/i);
    if (match) answerKey.set(Number(match[1] ?? 0), (match[2] ?? '').toUpperCase());
  }
  return { questionText: lines.slice(0, answerStart).join('\n'), answerKey };
}

export function parseQuestionText(text: string): ImportedQuestionDraft[] {
  const normalized = text.replace(/\u00a0/g, ' ').replace(/\r/g, '').trim();
  if (!normalized) return [];
  const { questionText, answerKey } = extractAnswerKey(normalized);
  const lines = questionText.split('\n');
  const questionStart = /^\s*(?:question\s*)?(?:q\s*[-.]?\s*)?(\d{1,3})\s*[).:\-]\s*(.+)$/i;
  const blocks: Array<{ number: number; lines: string[] }> = [];
  let current: { number: number; lines: string[] } | null = null;

  for (const line of lines) {
    const start = line.match(questionStart);
    if (start) {
      if (current) blocks.push(current);
      current = { number: Number(start[1] ?? 0), lines: [(start[2] ?? '').trim()] };
      continue;
    }
    if (current) current.lines.push(line.trim());
  }
  if (current) blocks.push(current);

  // If the source has no numbered questions, use separated paragraphs as editable drafts.
  if (blocks.length === 0) {
    const paragraphs = questionText.split(/\n\s*\n+/).map((part) => part.trim()).filter(Boolean);
    const source = paragraphs.length ? paragraphs : [questionText];
    return source.slice(0, 200).map((prompt) => ({
      prompt: prompt.slice(0, 5000), type: 'short_answer', options: [], correctAnswer: null,
      explanation: '', points: 1, mediaUrls: [],
    }));
  }

  return blocks.slice(0, 200).map((block) => {
    const promptLines: string[] = [];
    const options: string[] = [];
    let inlineAnswer = '';
    let points = 1;
    for (const rawLine of block.lines) {
      const line = rawLine.trim();
      if (!line) continue;
      const answerMatch = line.match(/^(?:correct\s*)?answer\s*[:\-]\s*(.+)$/i);
      if (answerMatch) { inlineAnswer = (answerMatch[1] ?? '').trim(); continue; }
      const optionMatch = line.match(/^\s*(?:\(?([A-H])\)?[).:\-]|\(([1-8])\))\s*(.+)$/i);
      if (optionMatch) { options.push((optionMatch[3] ?? '').trim()); continue; }
      const marks = line.match(/\b(\d{1,3})\s*(?:marks?|points?)\b/i);
      if (marks) points = Math.max(1, Math.min(1000, Number(marks[1])));
      promptLines.push(line.replace(/\s*\(\s*\d+\s*(?:marks?|points?)\s*\)\s*/i, ' ').trim());
    }
    const prompt = promptLines.join(' ').replace(/\s+/g, ' ').trim().slice(0, 5000);
    const key = inlineAnswer || answerKey.get(block.number) || '';
    const type: QuestionType = options.length >= 2
      ? (/[,;|]/.test(key) ? 'multiple_choice' : 'single_choice')
      : 'short_answer';
    return {
      prompt: prompt || `Question ${block.number}`,
      type,
      options: options.slice(0, 8),
      correctAnswer: options.length >= 2 ? resolveAnswer(key, options, type === 'multiple_choice') : key || null,
      explanation: '', points, mediaUrls: [],
    };
  });
}

function getCell(row: Record<string, unknown>, aliases: string[]): string {
  const values = new Map(Object.entries(row).map(([key, value]) => [normalizeHeader(key), cleanText(value)]));
  for (const alias of aliases) {
    const value = values.get(normalizeHeader(alias));
    if (value) return value;
  }
  return '';
}

function parseSpreadsheet(workbook: XLSX.WorkBook): ImportedQuestionDraft[] {
  const sheet = workbook.Sheets[workbook.SheetNames[0] ?? ''];
  if (!sheet) return [];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  return rows.slice(0, 200).flatMap((row): ImportedQuestionDraft[] => {
    const prompt = getCell(row, ['question', 'prompt', 'question text', 'question_text', 'text']);
    if (!prompt) return [];

    const options = [
      getCell(row, ['option a', 'optiona', 'a']), getCell(row, ['option b', 'optionb', 'b']),
      getCell(row, ['option c', 'optionc', 'c']), getCell(row, ['option d', 'optiond', 'd']),
      getCell(row, ['option e', 'optione', 'e']), getCell(row, ['option f', 'optionf', 'f']),
      getCell(row, ['option g', 'optiong', 'g']), getCell(row, ['option h', 'optionh', 'h']),
    ].filter(Boolean);
    const joinedOptions = getCell(row, ['options', 'choices']);
    if (options.length === 0 && joinedOptions) {
      options.push(...joinedOptions.split(/[\n|;]/).map((item) => item.trim()).filter(Boolean));
    }

    const typeText = getCell(row, ['type', 'question type']).toLowerCase().replace(/[\s-]/g, '_');
    const answer = getCell(row, ['correct answer', 'correct_answer', 'answer key', 'answer', 'key']);
    const type: QuestionType = typeText.includes('multiple') || (options.length >= 2 && /[,;|]/.test(answer))
      ? 'multiple_choice'
      : typeText.includes('short') || options.length < 2 ? 'short_answer' : 'single_choice';
    const points = Number(getCell(row, ['marks', 'points', 'score'])) || 1;
    const resolved = type === 'short_answer' ? answer || null : resolveAnswer(answer, options, type === 'multiple_choice');

    const draft: ImportedQuestionDraft = {
      prompt: prompt.slice(0, 5000),
      type,
      options: options.slice(0, 8),
      correctAnswer: resolved,
      explanation: getCell(row, ['explanation', 'solution']).slice(0, 2000),
      points: Math.max(1, Math.min(1000, points)),
      mediaUrls: [],
    };
    return [draft];
  });
}

async function extractPdfText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pageTexts: string[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    pageTexts.push(content.items.map((item) => ('str' in item ? `${item.str}${'hasEOL' in item && item.hasEOL ? '\n' : ' '}` : '')).join(''));
  }
  return pageTexts.join('\n\n');
}

async function extractDocxText(file: File): Promise<string> {
  const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return result.value;
}

async function extractImageText(file: File, onProgress?: (message: string) => void): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  onProgress?.('Loading English OCR engine… (first use downloads the OCR language model)');
  const worker = await createWorker('eng', 1, {
    logger: (message) => {
      if (message.status === 'recognizing text') onProgress?.(`Reading image… ${Math.round((message.progress ?? 0) * 100)}%`);
    },
  });
  try {
    const result = await worker.recognize(file);
    return result.data.text;
  } finally {
    await worker.terminate();
  }
}

export async function extractQuestionsFromFile(
  file: File,
  onProgress?: (message: string) => void
): Promise<ImportedQuestionDraft[]> {
  if (file.size > MAX_IMPORT_FILE_BYTES) throw new Error(`${file.name} is larger than 10 MB`);
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  let drafts: ImportedQuestionDraft[];
  if (extension === 'xlsx' || extension === 'xls' || extension === 'csv') {
    onProgress?.(`Reading spreadsheet: ${file.name}`);
    const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    drafts = parseSpreadsheet(workbook);
  } else {
    let text = '';
    if (extension === 'pdf') {
      onProgress?.(`Extracting text from PDF: ${file.name}`);
      text = await extractPdfText(file);
      if (!text.trim()) throw new Error('This PDF has no selectable text. For scanned PDFs, upload the pages as images instead.');
    } else if (extension === 'docx') {
      onProgress?.(`Reading Word document: ${file.name}`);
      text = await extractDocxText(file);
    } else if (extension === 'txt') {
      onProgress?.(`Reading text file: ${file.name}`);
      text = await file.text();
    } else if (['png', 'jpg', 'jpeg', 'webp'].includes(extension)) {
      text = await extractImageText(file, onProgress);
    } else {
      throw new Error(`${file.name}: unsupported file type. Use PDF, DOCX, XLSX, CSV, TXT, JPG, PNG or WEBP.`);
    }
    drafts = parseQuestionText(text);
  }
  if (drafts.length === 0) throw new Error(`${file.name}: no questions were detected. Check the file or use manual entry.`);
  return drafts;
}
