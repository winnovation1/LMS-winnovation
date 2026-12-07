import { useMutation, useQuery } from '@tanstack/react-query';
import type { CertificateDownloadDto, StudentCertificateStatusDto } from '@forge-loom/shared-types';
import { apiRequest } from '../../lib/apiClient';
import { certificateStatusKey } from '../course-player/hooks';

/**
 * Downloads a certificate PDF. Asks the server for a freshly signed link each
 * time (links expire after an hour, so the one in the certificate list may be
 * stale), then navigates to it — the link is served as an attachment, so the
 * browser downloads the file and stays on the page.
 */
export function useCertificateDownload() {
  return useMutation({
    mutationFn: async (certificateId: string) => {
      const { url } = await apiRequest<CertificateDownloadDto>(
        `/api/certificates/${certificateId}/download`
      );
      window.location.assign(url);
    },
  });
}

/** Completion and certificate status for each course the student is enrolled in. */
export function useCertificateStatus() {
  return useQuery({
    queryKey: certificateStatusKey,
    queryFn: () =>
      apiRequest<{ courses: StudentCertificateStatusDto[] }>('/api/certificates/status').then(
        (r) => r.courses
      ),
  });
}
