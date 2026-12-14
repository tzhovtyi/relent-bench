import type { Calibration } from '../types';
import { busyLoop } from './background';

export const TARGET_FRAME_SHARE = 0.3;

export const CALIBRATION_TOLERANCE = 0.1;
const STEP_SCALE = 1.05;
const MAX_STEPS = 200;
const INITIAL_ITERATIONS = 10_000;

function timeBusyLoop(iterations: number): number {
  const start = performance.now();
  busyLoop(iterations);
  return performance.now() - start;
}

function shortestOfTwoTimings(iterations: number): number {
  return Math.min(timeBusyLoop(iterations), timeBusyLoop(iterations));
}

export function calibrateLoad(frameIntervalMs: number): Calibration {
  const targetMs = TARGET_FRAME_SHARE * frameIntervalMs;
  let iterations = INITIAL_ITERATIONS;
  for (let step = 0; step < MAX_STEPS; step += 1) {
    const measuredMs = shortestOfTwoTimings(iterations);
    if (measuredMs >= targetMs) {
      if (measuredMs > (1 + CALIBRATION_TOLERANCE) * targetMs) {
        throw new Error(
          `load calibration overshot the target of ${targetMs.toFixed(2)} ms: ${iterations} iterations take ${measuredMs.toFixed(2)} ms`,
        );
      }
      return { iterations, measuredFrameShare: measuredMs / frameIntervalMs };
    }
    iterations = Math.round(iterations * STEP_SCALE);
  }
  throw new Error(
    `load calibration did not reach the target of ${targetMs.toFixed(2)} ms within ${MAX_STEPS} steps`,
  );
}
