import type { FrameIntervalProbe } from '../types';
import { nextFrames, recordFrames } from './frames';
import { frameIntervals, quantile } from './metrics';

const FRAME_SAMPLES = 60;

export async function probeFrameInterval(): Promise<FrameIntervalProbe> {
  const stopFrames = recordFrames();
  await nextFrames(FRAME_SAMPLES + 1);
  const intervals = frameIntervals(stopFrames());
  return {
    medianMs: quantile(intervals, 0.5),
    interquartileRangeMs: quantile(intervals, 0.75) - quantile(intervals, 0.25),
  };
}
