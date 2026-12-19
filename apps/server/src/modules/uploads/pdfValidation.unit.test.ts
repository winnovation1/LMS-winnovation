import { describe, expect, it } from 'vitest';
import { isCloudinaryPdfUrl, validatePdfUpload } from './pdfValidation.js';

describe('PDF upload validation', () => {
  it('accepts a PDF signature and Cloudinary raw PDF URL', () => {
    expect(validatePdfUpload('paper.PDF', Buffer.from('%PDF-1.7\n'))).toBeNull();
    expect(
      isCloudinaryPdfUrl(
        'https://res.cloudinary.com/test-cloud/raw/upload/v1/forge-loom/assessments/paper.pdf',
        'test-cloud'
      )
    ).toBe(true);
  });

  it('rejects a renamed non-PDF, wrong extension, oversize file and untrusted URL', () => {
    expect(validatePdfUpload('paper.pdf', Buffer.from('not a PDF'))).toMatch(/valid PDF/);
    expect(validatePdfUpload('paper.txt', Buffer.from('%PDF-1.7'))).toMatch(/must be a PDF/);
    expect(validatePdfUpload('large.pdf', Buffer.alloc(10 * 1024 * 1024 + 1))).toMatch(/10 MB/);
    expect(isCloudinaryPdfUrl('https://attacker.example/paper.pdf', 'test-cloud')).toBe(false);
  });
});
