import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Spinner } from '../ui/Spinner';

// Minimal slice of the YouTube IFrame Player API we actually use — the full
// typings live in a separate @types package we don't depend on, and this is
// the only file that needs them.
interface YouTubePlayerInstance {
  getCurrentTime(): number;
  getDuration(): number;
  getPlaybackRate(): number;
  destroy(): void;
}

interface YouTubePlayerOptions {
  videoId: string;
  playerVars?: { start?: number; rel?: 0 | 1 };
  events?: {
    onReady?: () => void;
    onStateChange?: (event: { data: number }) => void;
    onError?: (event: { data: number }) => void;
  };
}

interface YouTubeNamespace {
  Player: new (container: HTMLElement, options: YouTubePlayerOptions) => YouTubePlayerInstance;
}

declare global {
  interface Window {
    YT?: YouTubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const YT_ENDED = 0;
const YT_PLAYING = 1;
const YT_PAUSED = 2;
const YT_BUFFERING = 3;

/** How often the playhead is sampled locally while playing (no network). */
const SAMPLE_INTERVAL_MS = 1000;
/** How often a progress report is sent while playing. */
const REPORT_INTERVAL_MS = 10_000;
/** Playhead drift beyond this (seconds) between samples is treated as a seek. */
const SEEK_TOLERANCE_SECONDS = 3;

let apiLoadPromise: Promise<YouTubeNamespace> | null = null;

function loadYouTubeApi(): Promise<YouTubeNamespace> {
  // window.YT exists as a stub while the API is still loading; Player only
  // appears once it's ready.
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (apiLoadPromise) {
    return apiLoadPromise;
  }

  apiLoadPromise = new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (window.YT) resolve(window.YT);
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = () => {
      // Blocked or offline: forget the failed attempt so a retry reloads it.
      apiLoadPromise = null;
      script.remove();
      reject(new Error('YouTube player script failed to load'));
    };
    document.head.appendChild(script);
  });
  return apiLoadPromise;
}

// https://developers.google.com/youtube/iframe_api_reference#onError
function playerErrorMessage(code: number): string {
  switch (code) {
    case 100:
      return 'This video is unavailable — it may have been removed or made private.';
    case 101:
    case 150:
      return "This video's owner doesn't allow it to be played here.";
    default:
      return "This video couldn't be played.";
  }
}

type PlayerStatus =
  { kind: 'loading' } | { kind: 'ready' } | { kind: 'error'; message: string; retryable: boolean };

interface YouTubePlayerProps {
  videoId: string;
  /**
   * Where to start playback. Read once, when the player is created for this
   * video — later changes (e.g. a refetched resume point) are ignored so they
   * can't restart a video that's already playing.
   */
  initialPositionSeconds?: number;
  /**
   * Called with the playhead position: every ~10s while playing, on pause, on
   * end, around detected seeks, and on unmount while playing. The server
   * decides what counts as watched; this just reports faithfully.
   */
  onProgress: (positionSeconds: number, durationSeconds: number) => void;
}

export function YouTubePlayer({
  videoId,
  initialPositionSeconds = 0,
  onProgress,
}: YouTubePlayerProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;
  const initialPositionRef = useRef(initialPositionSeconds);
  initialPositionRef.current = initialPositionSeconds;
  const [status, setStatus] = useState<PlayerStatus>({ kind: 'loading' });
  // Bumped by "Try again" — the only thing besides videoId that rebuilds the player.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    // The IFrame API replaces the element it's given with an <iframe>. Hand
    // it a throwaway child so the React-owned host stays in the DOM and a
    // later re-init (StrictMode, a new videoId) has somewhere to mount.
    const mount = document.createElement('div');
    mount.className = 'h-full w-full';
    host.appendChild(mount);

    let cancelled = false;
    let player: YouTubePlayerInstance | null = null;
    let ready = false;
    let sampleTimer: number | null = null;
    let lastSample: { position: number; at: number } | null = null;
    let lastReportAt = 0;
    const startAt = Math.max(0, Math.floor(initialPositionRef.current));

    function durationNow(): number {
      const duration = player?.getDuration() ?? 0;
      return duration > 0 ? duration : 0;
    }

    function report(position: number) {
      const duration = durationNow();
      if (duration <= 0) return;
      onProgressRef.current(Math.min(Math.max(position, 0), duration), duration);
      lastReportAt = Date.now();
    }

    // Compares the playhead with where continuous playback would have put it.
    // On a mismatch (a seek) it reports the last pre-seek position — so the
    // stretch actually watched gets credited — then the new position, so the
    // server measures the next segment from there.
    function sample() {
      if (!player || !ready) return;
      const position = player.getCurrentTime();
      const now = Date.now();
      if (lastSample) {
        const rate = player.getPlaybackRate() || 1;
        const expected = lastSample.position + ((now - lastSample.at) / 1000) * rate;
        if (Math.abs(position - expected) > SEEK_TOLERANCE_SECONDS) {
          report(lastSample.position);
          report(position);
          lastSample = { position, at: now };
          return;
        }
      }
      lastSample = { position, at: now };
      if (now - lastReportAt >= REPORT_INTERVAL_MS) {
        report(position);
      }
    }

    function startSampling() {
      stopSampling();
      sampleTimer = window.setInterval(sample, SAMPLE_INTERVAL_MS);
    }

    function stopSampling() {
      if (sampleTimer !== null) {
        window.clearInterval(sampleTimer);
        sampleTimer = null;
      }
    }

    loadYouTubeApi().then(
      (YT) => {
        if (cancelled) return;
        player = new YT.Player(mount, {
          videoId,
          playerVars: { start: startAt, rel: 0 },
          events: {
            onReady: () => {
              ready = true;
              if (!cancelled) setStatus({ kind: 'ready' });
            },
            onError: ({ data }) => {
              stopSampling();
              if (!cancelled) {
                setStatus({
                  kind: 'error',
                  message: playerErrorMessage(data),
                  retryable: data !== 100 && data !== 101 && data !== 150,
                });
              }
            },
            onStateChange: ({ data }) => {
              if (!player || !ready) return;
              if (data === YT_PLAYING) {
                const position = player.getCurrentTime();
                // Moved while not playing (seeked while paused, or a seek that
                // went through buffering): anchor the new position first.
                if (
                  lastSample &&
                  Math.abs(position - lastSample.position) > SEEK_TOLERANCE_SECONDS
                ) {
                  report(lastSample.position);
                  report(position);
                }
                lastSample = { position, at: Date.now() };
                startSampling();
              } else if (data === YT_PAUSED) {
                sample();
                stopSampling();
                report(player.getCurrentTime());
              } else if (data === YT_ENDED) {
                sample();
                stopSampling();
                // The playhead can stop a hair short of getDuration(); the
                // video did play to the end.
                report(durationNow());
                lastSample = { position: durationNow(), at: Date.now() };
              } else if (data === YT_BUFFERING) {
                sample();
                stopSampling();
              }
            },
          },
        });
      },
      () => {
        if (!cancelled) {
          setStatus({
            kind: 'error',
            message:
              "The video player couldn't load. Check your connection or any content blocker.",
            retryable: true,
          });
        }
      }
    );

    return () => {
      cancelled = true;
      const wasPlaying = sampleTimer !== null;
      stopSampling();
      if (player && ready && wasPlaying) {
        report(player.getCurrentTime());
      }
      player?.destroy();
      player = null;
      // Whatever the API left behind (the iframe or our mount node). The host
      // has no React children, so clearing it is safe.
      host.replaceChildren();
    };
  }, [videoId, attempt]);

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black">
      <div ref={hostRef} className="h-full w-full" />
      {status.kind === 'loading' && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-900">
          <Spinner size="lg" label="Loading video" className="border-white border-t-transparent" />
        </div>
      )}
      {status.kind === 'error' && (
        <div
          role="alert"
          className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-900 px-6 text-center text-sm text-slate-200"
        >
          <AlertTriangle size={28} className="text-amber-400" />
          <p className="max-w-sm">{status.message}</p>
          {status.retryable && (
            <button
              type="button"
              onClick={() => {
                setStatus({ kind: 'loading' });
                setAttempt((n) => n + 1);
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              <RotateCcw size={13} /> Try again
            </button>
          )}
        </div>
      )}
    </div>
  );
}
