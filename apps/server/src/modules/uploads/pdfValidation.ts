export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export function isPdfBuffer(buffer: Buffer): boolean {
  return buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

export function isCloudinaryPdfUrl(value: string, cloudName: string): boolean {
  try {
    const url = new URL(value);
    const path = url.pathname.split('/').filter(Boolean);
    return (
      url.protocol === 'https:' &&
      url.hostname === 'res.cloudinary.com' &&
      path[0] === cloudName &&
      path[1] === 'raw' &&
      path[2] === 'upload' &&
      /\.pdf$/i.test(path[path.length - 1] ?? '')
    );
  } catch {
    return false;
  }
}

export function validatePdfUpload(fileName: string, buffer: Buffer): string | null {
  if (!fileName.toLowerCase().endsWith('.pdf')) return 'Question paper must be a PDF file';
  if (buffer.length === 0) return 'The file is empty';
  if (buffer.length > MAX_UPLOAD_BYTES) return 'Files must be 10 MB or smaller';
  if (!isPdfBuffer(buffer)) return 'The uploaded file is not a valid PDF';
  return null;
}
