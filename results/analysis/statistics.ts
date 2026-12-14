import { median, quantile } from '../../core/src/measure/metrics';
import { mulberry32 } from '../../core/src/determinism/random';
import { BOOTSTRAP_RESAMPLES, BOOTSTRAP_SEED, CONFIDENCE_LEVEL } from './thresholds';

export interface Interval {
  low: number;
  high: number;
}

export interface Estimate {
  median: number;
  interval: Interval;
}

export function disjoint(left: Interval, right: Interval): boolean {
  return left.high < right.low || right.high < left.low;
}

function resampledMedian(values: number[], random: () => number): number {
  return median(values.map(() => values[Math.floor(random() * values.length)]!));
}

function bootstrapInterval(statistic: (random: () => number) => number): Interval {
  const random = mulberry32(BOOTSTRAP_SEED);
  const samples = Array.from({ length: BOOTSTRAP_RESAMPLES }, () => statistic(random));
  const tail = (1 - CONFIDENCE_LEVEL) / 2;
  return { low: quantile(samples, tail), high: quantile(samples, 1 - tail) };
}

export function estimateMedian(values: number[]): Estimate {
  return {
    median: median(values),
    interval: bootstrapInterval((random) => resampledMedian(values, random)),
  };
}

export function estimateRatio(numerator: number[], denominator: number[]): Estimate {
  return {
    median: median(numerator) / median(denominator),
    interval: bootstrapInterval(
      (random) => resampledMedian(numerator, random) / resampledMedian(denominator, random),
    ),
  };
}
