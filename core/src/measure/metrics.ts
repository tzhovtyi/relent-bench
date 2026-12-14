import type { FrameMetrics } from '../types';

export function quantile(values: number[], fraction: number): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((left, right) => left - right);
  const position = (sorted.length - 1) * fraction;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  return sorted[lower]! + (sorted[upper]! - sorted[lower]!) * (position - lower);
}

export function median(values: number[]): number {
  return quantile(values, 0.5);
}

export function frameIntervals(frameTimestamps: number[]): number[] {
  return frameTimestamps.slice(1).map((timestamp, index) => timestamp - frameTimestamps[index]!);
}

export function bracket(frameTimestamps: number[], from: number, to: number): number[] {
  const lastBefore = frameTimestamps.findLastIndex((timestamp) => timestamp <= from);
  const firstAfter = frameTimestamps.findIndex((timestamp) => timestamp >= to);
  const start = lastBefore === -1 ? 0 : lastBefore;
  const end = firstAfter === -1 ? frameTimestamps.length - 1 : firstAfter;
  return frameTimestamps.slice(start, end + 1);
}

export function frameMetrics(frameTimestamps: number[], frameIntervalMs: number): FrameMetrics {
  let maxBlockingMs = 0;
  let totalBlockingMs = 0;
  let framesSkipped = 0;
  for (const interval of frameIntervals(frameTimestamps)) {
    const blocking = Math.max(0, interval - frameIntervalMs);
    if (blocking > maxBlockingMs) maxBlockingMs = blocking;
    totalBlockingMs += blocking;
    framesSkipped += Math.max(0, Math.round(interval / frameIntervalMs) - 1);
  }
  return {
    maxBlockingMs,
    totalBlockingMs,
    framesRendered: frameTimestamps.length,
    framesSkipped,
  };
}
