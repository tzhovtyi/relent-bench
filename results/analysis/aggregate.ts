import type { Calibration, Environment, Level, RunConfig, ScenarioId } from '../../core/src/types';
import type { Distribution, Interval } from './statistics';

export const METRIC_NAMES = [
  'durationMs',
  'maxBlockingMs',
  'totalBlockingMs',
  'totalBlockingCorrectedMs',
  'framesSkipped',
  'framesSkippedShare',
] as const;

export type MetricName = (typeof METRIC_NAMES)[number];

export type MetricValues = Record<MetricName, number>;

export interface RunReference {
  runId: string;
  startedAt: string;
  frameIntervalMs: number;
  frameIntervalRangeMs: number;
  calibration: Calibration;
}

export interface QualityCheck {
  name: string;
  value: number;
  threshold: number;
  satisfied: boolean;
}

export interface RatioSummary {
  median: number;
  interval: Interval;
}

export interface HashCheck {
  values: string[];
  matchesReference: boolean;
}

export interface Verdict {
  metric: MetricName;
  medianDifference: number;
  threshold: number;
  intervalsDisjoint: boolean;
  different: boolean;
}

export interface AggregateRow {
  level: Level;
  executorId: string | null;
  repeats: number;
  hash: HashCheck | null;
  metrics: Record<MetricName, Distribution>;
  durationRatioToReference: RatioSummary | null;
  verdicts: Verdict[];
}

export interface ScenarioAggregate {
  scenarioId: ScenarioId;
  volume: number;
  parameters: Record<string, number>;
  loadBlockingPerFrameMs: number;
  noiseFloorMs: number;
  blockingThresholdMs: number;
  durationThresholdMs: number;
  rows: AggregateRow[];
}

export interface Aggregate {
  runLabel: string;
  generatedAt: string;
  config: Omit<RunConfig, 'orderSeed'> & { orderSeeds: number[] };
  environment: Environment;
  runs: RunReference[];
  frameIntervalMs: number;
  bootstrap: { resamples: number; seed: number; confidenceLevel: number };
  quality: QualityCheck[];
  scenarios: ScenarioAggregate[];
}
