// Pure crediting rules for lesson video progress — no I/O, so they can be
// unit-tested directly.
//
// What this can and can't do: the browser only ever tells us "the playhead is
// at P of a D-second video". The YouTube IFrame API has no seek event, and the
// schema stores no watched-seconds total, so the server can't *prove* a video
// was watched. Instead it applies plausibility rules to successive reports:
//
//  - `percentWatched` is a verified watch *frontier*: how far into the video
//    the student has demonstrably played through, as a percentage. It only
//    advances when a report moves the playhead forward by a small segment
//    (a normal periodic report), no faster than real time allows, starting at
//    or just behind the current frontier. Seeking ahead, then watching from
//    there, doesn't extend it — the skipped stretch was never watched.
//  - The very first report has no earlier report to time it against, so it
//    is only credited if it's near the start (INITIAL_CREDIT_MAX_SECONDS) —
//    the player sends one about a second after playback begins. A first
//    report further in (seeking before pressing play) just sets the resume
//    point; otherwise a short video could be completed in one report.
//  - A large jump (a seek, either way) just moves the resume point.
//  - `completed` flips true once the frontier reaches the threshold and never
//    flips back (rewatching from the start can't undo it).
//
// This raises the bar from "drag the seek bar to the end" to "keep a tab
// playing for at least half the video's length" (2x is the fastest playback
// YouTube offers). It is NOT tamper-proof: a scripted client can still send
// plausible reports, and the video duration is client-reported (verifying it
// would need the YouTube Data API).

export const COMPLETION_THRESHOLD_PERCENT = 90;
/** YouTube's fastest playback speed. */
export const MAX_PLAYBACK_RATE = 2;
/** Network/timer jitter allowance, in seconds. */
export const TIMING_SLACK_SECONDS = 10;
/**
 * Largest forward move accepted as continuous playback between two reports.
 * The client reports every ~10s while playing (20s of video at 2x), so 60s
 * leaves room for a slow request without letting a seek through.
 */
export const MAX_SEGMENT_SECONDS = 60;
/**
 * A first-ever report (no stored row to time it against) is credited only up
 * to this position. The player reports ~1s after playback starts (~2s of
 * video at 2x); the rest is slack for a slow first sample.
 */
export const INITIAL_CREDIT_MAX_SECONDS = 5;
/** Hard ceiling on any reported time — no lesson video runs longer than a day. */
export const MAX_VIDEO_SECONDS = 24 * 60 * 60;

export interface StoredVideoProgress {
  lastPositionSeconds: number;
  durationSeconds: number;
  percentWatched: number;
  completed: boolean;
  updatedAt: Date;
}

export interface VideoProgressReport {
  positionSeconds: number;
  durationSeconds: number;
}

export type ProgressDecision =
  /** Nothing to store: the report was ahead of what real time allows. */
  | { kind: 'ignore' }
  | {
      kind: 'write';
      /** Whether the reported segment counted as watched playback. */
      credited: boolean;
      values: Omit<StoredVideoProgress, 'updatedAt'>;
    };

export function decideProgressUpdate(
  previous: StoredVideoProgress | null,
  report: VideoProgressReport,
  now: Date
): ProgressDecision {
  // Columns are Int; the player reports fractional seconds. A duration only
  // ever grows, so a single bogus short value can't shrink the denominator
  // after a real one has been seen. Never below 1: durationSeconds = 0 is
  // reserved for "mark as read" rows on text-only lessons (courseCompletion.ts
  // tells the two apart by it).
  const durationSeconds = Math.max(
    1,
    Math.round(report.durationSeconds),
    previous?.durationSeconds ?? 0
  );
  const position = clamp(Math.round(report.positionSeconds), 0, durationSeconds);

  const previousPosition = clamp(previous?.lastPositionSeconds ?? 0, 0, durationSeconds);
  // The frontier is stored only as a whole percentage, so in seconds it is
  // known to within 1% of the duration (it may sit up to that much behind the
  // true frontier; `tolerance` below absorbs it).
  const frontier = previous
    ? Math.floor((previous.percentWatched / 100) * previous.durationSeconds)
    : 0;
  const wasCompleted = previous?.completed ?? false;
  // The percentage to keep when the frontier doesn't move. It is carried over
  // as stored — NOT recomputed from `frontier`: flooring seconds and then the
  // percentage again on every write lost up to 1% per report (27% → 26% → …),
  // so replaying, pausing or seeking back wore earned progress down until the
  // frontier fell too far behind the playhead to ever extend again.
  // Only a real change in the video's length rescales it.
  const durationChanged =
    previous !== null &&
    durationSeconds > previous.durationSeconds + Math.ceil(previous.durationSeconds / 100);
  const keptPercent =
    previous && !durationChanged
      ? previous.percentWatched
      : percentOf(frontier, durationSeconds, previous);

  const delta = position - previousPosition;
  // Without a stored row there's no clock to check the report against, so
  // only a report near the start counts as continuous playback from 0.
  const isContinuous =
    delta > 0 &&
    delta <= MAX_SEGMENT_SECONDS &&
    (previous !== null || position <= INITIAL_CREDIT_MAX_SECONDS);

  if (!isContinuous) {
    // A seek (either direction), a repeat of the same position, or a first
    // report beyond INITIAL_CREDIT_MAX_SECONDS: remember where the student is
    // so the next segment is measured from here, but credit nothing.
    return {
      kind: 'write',
      credited: false,
      values: {
        lastPositionSeconds: position,
        durationSeconds,
        percentWatched: keptPercent,
        completed: wasCompleted,
      },
    };
  }

  if (previous) {
    const elapsedSeconds = Math.max(0, (now.getTime() - previous.updatedAt.getTime()) / 1000);
    if (delta > elapsedSeconds * MAX_PLAYBACK_RATE + TIMING_SLACK_SECONDS) {
      // Further than the clock allows since the last saved report. Store
      // nothing — not even the timestamp — so the next report is judged over
      // the longer real-time window; genuine playback catches up, and a burst
      // of fake reports doesn't.
      return { kind: 'ignore' };
    }
  }

  // Percentages are stored as whole numbers, so the stored frontier can sit
  // up to 1% of the duration behind the true one.
  const tolerance = TIMING_SLACK_SECONDS + Math.ceil(durationSeconds / 100);
  const extendsFrontier = previousPosition <= frontier + tolerance && position > frontier;
  // Extending can only add: never below what was already earned.
  const percentWatched = extendsFrontier
    ? Math.max(keptPercent, percentOf(position, durationSeconds, previous))
    : keptPercent;

  return {
    kind: 'write',
    credited: true,
    values: {
      lastPositionSeconds: position,
      durationSeconds,
      percentWatched,
      completed: wasCompleted || percentWatched >= COMPLETION_THRESHOLD_PERCENT,
    },
  };
}

function percentOf(
  frontierSeconds: number,
  durationSeconds: number,
  previous: StoredVideoProgress | null
): number {
  if (durationSeconds <= 0) return previous?.percentWatched ?? 0;
  return clamp(Math.floor((frontierSeconds / durationSeconds) * 100), 0, 100);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
