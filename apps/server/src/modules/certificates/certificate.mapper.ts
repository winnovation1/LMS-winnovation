import type { CertificateDto } from '@forge-loom/shared-types';
import type { Certificate } from '@prisma/client';
import { getCertificateDownloadUrl, verifyUrlSettings } from './certificate.service.js';
import { certificateVerifyUrl, resolveVerifyBaseUrl } from './verificationUrl.js';

/**
 * The shareable verification link. If no public URL is configured (only
 * possible in production, where issuing is then refused anyway), listing
 * still works: fall back to the app-relative /verify/:token route.
 */
function shareableVerifyUrl(token: string): string {
  try {
    return certificateVerifyUrl(resolveVerifyBaseUrl(verifyUrlSettings()).baseUrl, token);
  } catch {
    return certificateVerifyUrl('', token);
  }
}

// pdfKey (the storage key) is deliberately not exposed.
export function toCertificateDto(certificate: Certificate): CertificateDto {
  return {
    id: certificate.id,
    courseTitle: certificate.courseTitle,
    issuingBody: certificate.issuingBody,
    token: certificate.token,
    issuedAt: certificate.issuedAt.toISOString(),
    verifyUrl: shareableVerifyUrl(certificate.token),
    // Short-lived; the client fetches a fresh one via GET /:id/download.
    downloadUrl: getCertificateDownloadUrl(certificate).url,
  };
}
