import { quantile } from '../../core/src/measure/metrics';
import { mulberry32 } from '../../core/src/determinism/random';
import { BOOTSTRAP_RESAMPLES, BOOTSTRAP_SEED, CONFIDENCE_LEVEL } from './thresholds';

export interface Interval {
  low: number;
  high: number;
}

export interface Distribution {
  repeats: number;
  median: number;
  medianInterval: Interval;
}

export function disjoint(left: Interval, right: Interval): boolean {
  return left.high < right.low || right.high < left.low;
}

function resample(values: number[], random: () => number): number[] {
  const drawn = new Array<number>(values.length);
  for (let index = 0; index < values.length; index += 1) {
    drawn[index] = values[Math.floor(random() * values.length)]!;
  }
  return drawn;
}

function percentileInterval(resampled: number[]): Interval {
  const tail = (1 - CONFIDENCE_LEVEL) / 2;
  return {
    low: quantile(resampled, tail),
    high: quantile(resampled, 1 - tail),
  };
}

export function bootstrapMedianInterval(values: number[]): Interval {
  const random = mulberry32(BOOTSTRAP_SEED);
  const medians = new Array<number>(BOOTSTRAP_RESAMPLES);
  for (let index = 0; index < BOOTSTRAP_RESAMPLES; index += 1) {
    medians[index] = quantile(resample(values, random), 0.5);
  }
  return percentileInterval(medians);
}

export function bootstrapRatioInterval(numerator: number[], denominator: number[]): Interval {
  const random = mulberry32(BOOTSTRAP_SEED);
  const ratios = new Array<number>(BOOTSTRAP_RESAMPLES);
  for (let index = 0; index < BOOTSTRAP_RESAMPLES; index += 1) {
    ratios[index] =
      quantile(resample(numerator, random), 0.5) / quantile(resample(denominator, random), 0.5);
  }
  return percentileInterval(ratios);
}

export function describe(values: number[]): Distribution {
  return {
    repeats: values.length,
    median: quantile(values, 0.5),
    medianInterval: bootstrapMedianInterval(values),
  };
}
