import { describe, expect, it } from 'vitest';
import {
  COMPLETION_THRESHOLD_PERCENT,
  INITIAL_CREDIT_MAX_SECONDS,
  decideProgressUpdate,
  type ProgressDecision,
  type StoredVideoProgress,
} from './videoProgress.policy.js';

const T0 = new Date('2026-12-06T10:00:00Z');
const at = (seconds: number) => new Date(T0.getTime() + seconds * 1000);

function stored(decision: ProgressDecision, updatedAt: Date): StoredVideoProgress {
  if (decision.kind !== 'write') throw new Error('expected a write');
  return { ...decision.values, updatedAt };
}

/**
 * Simulates the real player: a first report ~1s after playback starts (its
 * first sample), then one every `step` seconds of real time while playing at
 * `rate`, starting from `from`, feeding each stored row back in.
 */
function play(
  duration: number,
  opts: { from?: number; to?: number; step?: number; rate?: number; start?: StoredVideoProgress | null; startTime?: number } = {}
) {
  const { from = 0, to = duration, step = 10, rate = 1 } = opts;
  let row = opts.start ?? null;
  let clock = opts.startTime ?? 0;
  let position = from;
  let first = true;
  while (position < to) {
    const dt = first ? 1 : step;
    first = false;
    clock += dt;
    position = Math.min(to, position + dt * rate);
    const decision = decideProgressUpdate(row, { positionSeconds: position, durationSeconds: duration }, at(clock));
    if (decision.kind === 'write') row = stored(decision, at(clock));
  }
  return { row: row!, clock };
}

describe('video progress crediting policy', () => {
  it('completes a video watched start to finish', () => {
    const { row } = play(300);
    expect(row.percentWatched).toBe(100);
    expect(row.completed).toBe(true);
  });

  it('completes a short video, including the final report sent on end (B2)', () => {
    // 25s video: first sample at 1s, periodic reports at 11s and 21s, then the on-end report at 25.
    let row: StoredVideoProgress | null = null;
    for (const [position, clock] of [[1, 1], [11, 11], [21, 21], [25, 25]] as const) {
      row = stored(decideProgressUpdate(row, { positionSeconds: position, durationSeconds: 25 }, at(clock)), at(clock));
    }
    expect(row!.completed).toBe(true);
    // Without the end report the last saved point is 20/25 = 80%: not complete.
    const withoutEnd = play(25, { to: 20 }).row;
    expect(withoutEnd.completed).toBe(false);
  });

  it('accepts fractional seconds from the player and stores whole numbers', () => {
    const decision = decideProgressUpdate(null, { positionSeconds: 9.87, durationSeconds: 212.53 }, T0);
    expect(decision).toMatchObject({ kind: 'write', values: { lastPositionSeconds: 10, durationSeconds: 213 } });
  });

  it('clamps a position past the end to the duration', () => {
    const decision = decideProgressUpdate(null, { positionSeconds: 50, durationSeconds: 40 }, T0);
    expect(decision.kind === 'write' && decision.values.lastPositionSeconds).toBe(40);
  });

  it('does not credit seeking straight to the end', () => {
    const decision = decideProgressUpdate(null, { positionSeconds: 600, durationSeconds: 600 }, T0);
    expect(decision).toMatchObject({ kind: 'write', credited: false, values: { percentWatched: 0, completed: false } });
  });

  it('does not credit watching only after skipping ahead', () => {
    // Watch 60s, seek to 500 of 600, watch to the end.
    const first = play(600, { to: 60 });
    const seek = stored(decideProgressUpdate(first.row, { positionSeconds: 500, durationSeconds: 600 }, at(first.clock + 1)), at(first.clock + 1));
    const { row } = play(600, { from: 500, start: seek, startTime: first.clock + 1 });
    expect(row.percentWatched).toBe(10);
    expect(row.completed).toBe(false);
  });

  it('ignores reports that move faster than real time allows, then catches up with genuine playback', () => {
    const start = play(600, { to: 30 }).row; // saved at t=30, position 30
    // 50s of video claimed only 2s later: impossible even at 2x.
    expect(decideProgressUpdate(start, { positionSeconds: 80, durationSeconds: 600 }, at(32))).toEqual({ kind: 'ignore' });
    // The same position reported once enough real time has passed is credited.
    const later = decideProgressUpdate(start, { positionSeconds: 80, durationSeconds: 600 }, at(60));
    expect(later).toMatchObject({ kind: 'write', credited: true, values: { lastPositionSeconds: 80 } });
  });

  it('allows 2x playback', () => {
    const { row } = play(300, { rate: 2 });
    expect(row.completed).toBe(true);
  });

  it('keeps a lesson completed when the student rewatches from the start (B5)', () => {
    const watched = play(120);
    expect(watched.row.completed).toBe(true);
    const restart = stored(decideProgressUpdate(watched.row, { positionSeconds: 0, durationSeconds: 120 }, at(watched.clock + 5)), at(watched.clock + 5));
    const { row } = play(120, { to: 30, start: restart, startTime: watched.clock + 5 });
    expect(row.completed).toBe(true);
    expect(row.percentWatched).toBe(100);
    expect(row.lastPositionSeconds).toBe(30); // resume point still follows the student
  });

  it('credits rewatching back through the frontier after seeking backwards', () => {
    const first = play(600, { to: 200 });
    const back = stored(decideProgressUpdate(first.row, { positionSeconds: 150, durationSeconds: 600 }, at(first.clock + 1)), at(first.clock + 1));
    const { row } = play(600, { from: 150, to: 300, start: back, startTime: first.clock + 1 });
    expect(row.percentWatched).toBe(50);
  });

  it(`completes at ${COMPLETION_THRESHOLD_PERCENT}% without watching the credits`, () => {
    const { row } = play(1000, { to: 900 });
    expect(row.completed).toBe(true);
  });

  it('does not let a smaller reported duration shrink a known one', () => {
    const { row } = play(600, { to: 60 });
    const decision = decideProgressUpdate(row, { positionSeconds: 70, durationSeconds: 70 }, at(70));
    expect(decision).toMatchObject({ kind: 'write', values: { durationSeconds: 600, completed: false } });
  });
});

describe('first report (M1: no clock to check it against yet)', () => {
  function report(row: StoredVideoProgress | null, position: number, duration: number, clock: number) {
    const decision = decideProgressUpdate(row, { positionSeconds: position, durationSeconds: duration }, at(clock));
    return decision.kind === 'write' ? stored(decision, at(clock)) : row;
  }

  it.each([20, 30, 50])('seeking to the end of a %ss video before playing credits nothing', (duration) => {
    // Seek near the end, press play: first sample, then the on-end report.
    let row = report(null, duration - 3, duration, 1);
    expect(row).toMatchObject({ percentWatched: 0, completed: false, lastPositionSeconds: duration - 3 });
    row = report(row, duration, duration, 4);
    expect(row).toMatchObject({ percentWatched: 0, completed: false });
  });

  it('a first report far into a long video only sets the resume point', () => {
    const decision = decideProgressUpdate(null, { positionSeconds: 59, durationSeconds: 600 }, T0);
    expect(decision).toMatchObject({ kind: 'write', credited: false, values: { lastPositionSeconds: 59, percentWatched: 0 } });
  });

  it(`credits a first report within ${INITIAL_CREDIT_MAX_SECONDS}s of the start`, () => {
    expect(decideProgressUpdate(null, { positionSeconds: 2, durationSeconds: 20 }, T0)).toMatchObject({ credited: true, values: { percentWatched: 10 } });
    expect(decideProgressUpdate(null, { positionSeconds: INITIAL_CREDIT_MAX_SECONDS + 1, durationSeconds: 20 }, T0)).toMatchObject({ credited: false, values: { percentWatched: 0 } });
  });

  it.each([
    [20, 1],
    [30, 1],
    [50, 1],
    [20, 2],
    [30, 2],
    [50, 2],
  ])('an honest student completes a %ss video at %sx', (duration, rate) => {
    const { row } = play(duration, { rate });
    expect(row.completed).toBe(true);
    expect(row.percentWatched).toBe(100);
  });

  it('completes a short video after a refresh mid-way (resume from the stored row)', () => {
    const before = play(50, { to: 21 }).row; // watched to 21s, then the page reloads
    expect(before.completed).toBe(false);
    // The player resumes at the stored position and reports ~1s later.
    const { row } = play(50, { from: before.lastPositionSeconds, start: before, startTime: 120 });
    expect(row.completed).toBe(true);
  });

  it('replaying the skipped part after seeking to the end completes it', () => {
    let row = report(null, 47, 50, 1); // seeked to the end first: nothing credited
    row = report(row, 0, 50, 3); // back to the start
    const { row: finished } = play(50, { start: row, startTime: 3 });
    expect(finished.completed).toBe(true);
  });

  it('a lesson completed earlier stays completed whatever the next first report says', () => {
    const done = play(30).row;
    const later = decideProgressUpdate(done, { positionSeconds: 28, durationSeconds: 30 }, at(10_000));
    expect(later).toMatchObject({ kind: 'write', values: { completed: true } });
  });
});

/**
 * Regression for the browser-found bug: on a 710s video progress went
 * 27% → 20% and then stopped rising (lastPositionSeconds 388 → 464, percent
 * stuck at 20) although the student only watched and rewound. Cause: the
 * frontier was re-floored from the whole-number percentage on every write.
 */
describe('rewinding and replaying (frontier precision regression)', () => {
  const D = 710;

  /** A stored row driven like the real player, with every percentage recorded. */
  function sim(duration = D) {
    let row: StoredVideoProgress | null = null;
    let clock = 0;
    const percents: number[] = [];
    const api = {
      get row() {
        return row!;
      },
      /** One report `dt` seconds of real time after the previous one. */
      send(position: number, dt: number) {
        clock += dt;
        const decision = decideProgressUpdate(row, { positionSeconds: position, durationSeconds: duration }, at(clock));
        if (decision.kind === 'write') row = stored(decision, at(clock));
        percents.push(row?.percentWatched ?? 0);
        return api;
      },
      /** Plays from the current position to `to` at `rate`: first sample after 1s, then every 10s. */
      playTo(to: number, rate = 1) {
        let position = row?.lastPositionSeconds ?? 0;
        let first = true;
        while (position < to) {
          const dt = first ? 1 : 10;
          first = false;
          position = Math.min(to, position + dt * rate);
          api.send(position, dt);
        }
        return api;
      },
      /** A seek as the player reports it: the pre-seek position, then the new one. */
      seek(to: number) {
        api.send(row!.lastPositionSeconds, 0);
        return api.send(to, 0);
      },
      neverDecreased() {
        return percents.every((p, i) => i === 0 || p >= percents[i - 1]!);
      },
    };
    return api;
  }

  it('reproduces the reported sequence: watched, paused a few times, kept watching', () => {
    const s = sim().playTo(192);
    expect(s.row.percentWatched).toBe(27);
    for (let i = 0; i < 3; i++) s.send(192, 5); // pause reports at the same spot
    s.playTo(464);
    // Was: 20% with lastPositionSeconds 464.
    expect(s.row.lastPositionSeconds).toBe(464);
    expect(s.row.percentWatched).toBe(65);
    expect(s.neverDecreased()).toBe(true);
  });

  it('normal playback from 0 completes, at 1x and at 2x', () => {
    expect(sim().playTo(D).row).toMatchObject({ percentWatched: 100, completed: true });
    const fast = sim().playTo(D, 2);
    expect(fast.row).toMatchObject({ percentWatched: 100, completed: true });
    expect(fast.neverDecreased()).toBe(true);
  });

  // 713s: 20% isn't a whole number of seconds (on 710s it is, which hid the decay).
  it('watch 20%, rewind to 0 and replay: progress holds, replayed part is not counted twice', () => {
    const s = sim(713).playTo(143);
    expect(s.row.percentWatched).toBe(20);
    s.seek(0).playTo(143);
    expect(s.row.percentWatched).toBe(20);
    expect(s.row.lastPositionSeconds).toBe(143);
    expect(s.neverDecreased()).toBe(true);
  });

  it('watch 20%, rewind to 0 and play past 20%: progress rises again', () => {
    const s = sim(713).playTo(143).seek(0).playTo(300);
    expect(s.row.percentWatched).toBe(42);
    expect(s.neverDecreased()).toBe(true);
  });

  it('survives many backward seeks', () => {
    const s = sim().playTo(200);
    for (const back of [150, 30, 190, 0, 120]) s.seek(back).playTo(Math.min(back + 40, 200));
    expect(s.row.percentWatched).toBe(28);
    s.playTo(D);
    expect(s.row.completed).toBe(true);
    expect(s.neverDecreased()).toBe(true);
  });

  it('still gives no credit for seeking forward, before or after rewinds', () => {
    const s = sim().playTo(142).seek(0).playTo(60).seek(600).playTo(D);
    expect(s.row.percentWatched).toBe(20);
    expect(s.row.completed).toBe(false);
  });

  it('resumes after a refresh without losing or inventing progress', () => {
    const before = sim().playTo(300).row;
    // Page reload: the player resumes at the stored position; next report ~1s later.
    let row = before;
    let clock = 10_000;
    for (let position = 301; position <= D; position = Math.min(D, position + 10)) {
      clock += position === 301 ? 1 : 10;
      row = stored(decideProgressUpdate(row, { positionSeconds: position, durationSeconds: D }, at(clock)), at(clock));
      if (position === D) break;
    }
    expect(row.completed).toBe(true);
  });

  it('a late, out-of-order report moves the resume point back but never the progress', () => {
    const s = sim().playTo(300);
    const earned = s.row.percentWatched;
    s.send(250, 1); // a delayed request from earlier playback arrives now
    expect(s.row.percentWatched).toBe(earned);
    expect(s.row.lastPositionSeconds).toBe(250);
    s.playTo(400);
    expect(s.row.percentWatched).toBe(56);
    expect(s.neverDecreased()).toBe(true);
  });

  it('a delayed report (slow network) is still credited when real time allows it', () => {
    const s = sim().playTo(100);
    s.send(150, 40); // 50s of video after 40s: fine at up to 2x
    expect(s.row.percentWatched).toBe(21);
  });

  it('a duration rounding up by a second does not shave progress', () => {
    const s = sim(D).playTo(192);
    const decision = decideProgressUpdate(s.row, { positionSeconds: 192, durationSeconds: D + 1 }, at(10_000));
    expect(decision).toMatchObject({ kind: 'write', values: { percentWatched: 27, durationSeconds: D + 1 } });
  });

  it('keeps the short-video first-report fix (M1)', () => {
    const s = sim(50).send(47, 1).send(50, 3);
    expect(s.row).toMatchObject({ percentWatched: 0, completed: false });
  });

  it('a completed lesson stays completed through rewinds and pauses', () => {
    const s = sim().playTo(D).seek(0).playTo(100);
    for (let i = 0; i < 5; i++) s.send(100, 5);
    expect(s.row).toMatchObject({ completed: true, percentWatched: 100 });
  });
});
