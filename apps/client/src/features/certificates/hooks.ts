import { useMutation, useQuery } from '@tanstack/react-query';
import type { StudentCertificateStatusDto } from '@forge-loom/shared-types';
import {
  ApiClientError,
  apiRequest,
  getAccessToken,
  refreshAccessToken,
} from '../../lib/apiClient';
import { certificateStatusKey } from '../course-player/hooks';

const API_BASE_URL =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) || 'http://localhost:4000';

function parseFilenameFromHeader(header: string | null): string {
  if (!header) return 'Winnovation-Certificate.pdf';
  const utf8Match = header.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1]);
    } catch {
      // fall through to ascii filename
    }
  }
  const plainMatch = header.match(/filename="([^"]+)"/i);
  return plainMatch?.[1] || 'Winnovation-Certificate.pdf';
}

/**
 * Downloads a certificate PDF with a clean "<Student Name> - <Course Name>.pdf"
 * filename directly from the API.
 */
export function useCertificateDownload() {
  return useMutation({
    mutationFn: async (certificateId: string) => {
      const fetchFile = () => {
        const token = getAccessToken();
        return fetch(`${API_BASE_URL}/api/certificates/${certificateId}/file`, {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
      };

      let response = await fetchFile();
      if (response.status === 401 && (await refreshAccessToken())) {
        response = await fetchFile();
      }
      if (!response.ok) {
        let message = 'Could not download certificate.';
        try {
          const err = (await response.json()) as { message?: string };
          if (err.message) message = err.message;
        } catch {
          // keep fallback
        }
        throw new ApiClientError(response.status, message);
      }

      const filename = parseFilenameFromHeader(response.headers.get('Content-Disposition'));
      const blob = await response.blob();
      const objectUrl = window.URL.createObjectURL(blob);
      try {
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      } finally {
        window.URL.revokeObjectURL(objectUrl);
      }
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
