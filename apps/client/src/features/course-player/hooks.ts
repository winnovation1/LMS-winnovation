import { useCallback, useRef, useState } from 'react';
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { VideoProgressDto } from '@forge-loom/shared-types';
import { apiRequest } from '../../lib/apiClient';
import { apiErrorMessage } from '../../lib/apiErrorMessage';

// Must match the keys used by useVideoProgress / useCourseProgress in
// features/student/hooks.ts, which read the same data.
export const videoProgressKey = (courseId: string) => ['student', 'video-progress', courseId];
export const courseProgressKey = (courseId: string) => ['student', 'course-progress', courseId];
export const certificateStatusKey = ['student', 'certificate-status'];

/**
 * A lesson just completed: the course rollup changed, and finishing the last
 * lesson moves the enrollment to "completed" on the server — refresh what
 * shows either.
 */
function onLessonCompleted(queryClient: QueryClient, courseId: string) {
  void queryClient.invalidateQueries({ queryKey: courseProgressKey(courseId) });
  void queryClient.invalidateQueries({ queryKey: certificateStatusKey });
  void queryClient.invalidateQueries({ queryKey: ['student', 'enrollments'] });
  void queryClient.invalidateQueries({ queryKey: ['student', 'courses'] });
}

function storeProgress(queryClient: QueryClient, courseId: string, progress: VideoProgressDto) {
  queryClient.setQueryData<VideoProgressDto[]>(videoProgressKey(courseId), (previous) => [
    ...(previous ?? []).filter((p) => p.dayNumber !== progress.dayNumber),
    progress,
  ]);
}

interface ProgressReport {
  dayNumber: number;
  positionSeconds: number;
  durationSeconds: number;
}

/**
 * Sends lesson playback reports to the server, one at a time and in order —
 * the server judges each report against the previous one, so they must not
 * overtake each other.
 *
 * On success the saved row is written straight into the video-progress cache
 * (no refetch every 10 seconds), and the course rollup is refetched only when
 * a lesson newly becomes complete. Failures are surfaced via `saveError`
 * rather than thrown; the next report carries the latest position anyway.
 */
export function useLessonProgressReporter(courseId: string | undefined) {
  const queryClient = useQueryClient();
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const [saveError, setSaveError] = useState<string | null>(null);

  const report = useCallback(
    ({ dayNumber, positionSeconds, durationSeconds }: ProgressReport) => {
      if (!courseId) return;
      queueRef.current = queueRef.current.then(async () => {
        try {
          const { progress } = await apiRequest<{ progress: VideoProgressDto }>(
            '/api/video-progress',
            { method: 'POST', body: { courseId, dayNumber, positionSeconds, durationSeconds } }
          );
          setSaveError(null);

          const cached = queryClient.getQueryData<VideoProgressDto[]>(videoProgressKey(courseId));
          const wasCompleted = cached?.find((p) => p.dayNumber === dayNumber)?.completed ?? false;
          storeProgress(queryClient, courseId, progress);
          if (progress.completed && !wasCompleted) {
            onLessonCompleted(queryClient, courseId);
          }
        } catch (err) {
          setSaveError(
            apiErrorMessage(err, "Your progress couldn't be saved. Check your connection.")
          );
        }
      });
    },
    [courseId, queryClient]
  );

  return { report, saveError };
}

/**
 * "Mark as read" for a text-only lesson. The server refuses video lessons
 * and anyone not enrolled; the saved row goes straight into the cache so the
 * lesson shows Completed at once, and the course percentage is refetched.
 */
export function useMarkLessonRead(courseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dayNumber: number) =>
      apiRequest<{ progress: VideoProgressDto }>('/api/video-progress/read', {
        method: 'POST',
        body: { courseId, dayNumber },
      }).then((r) => r.progress),
    onSuccess: (progress) => {
      storeProgress(queryClient, courseId, progress);
      onLessonCompleted(queryClient, courseId);
    },
  });
}
