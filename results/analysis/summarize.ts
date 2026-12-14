import { Level } from '../../core/src/types';
import type { Block, Protocol, Repeat } from '../../core/src/types';
import { median } from '../../core/src/measure/metrics';
import { CALIBRATION_TOLERANCE, TARGET_FRAME_SHARE } from '../../core/src/load/calibrate';
import { BASELINE_ID } from '../../core/src/runner/block';
import { disjoint, estimateMedian, estimateRatio } from './statistics';
import type { Estimate } from './statistics';
import {
  BOOTSTRAP_RESAMPLES,
  BOOTSTRAP_SEED,
  CONFIDENCE_LEVEL,
  DURATION_DIFFERENCE_SHARE,
  FRAME_INTERVAL_RANGE_SHARE,
} from './thresholds';

export const METRIC_NAMES = [
  'durationMs',
  'maxBlockingMs',
  'totalBlockingCorrectedMs',
  'framesSkippedShare',
] as const;

const VERDICT_METRICS = ['durationMs', 'maxBlockingMs', 'totalBlockingCorrectedMs'] as const;

type MetricName = (typeof METRIC_NAMES)[number];

export type Aggregate = ReturnType<typeof summarize>;

export type ScenarioAggregate = ReturnType<typeof summarizeScenario>;

function framesIn(repeat: Repeat): number {
  return repeat.framesRendered + repeat.framesSkipped;
}

function metricValues(
  repeat: Repeat,
  loadBlockingPerFrameMs: number,
  frameIntervalMs: number,
): Record<MetricName, number> {
  return {
    durationMs: repeat.durationMs,
    maxBlockingMs: repeat.maxBlockingMs,
    totalBlockingCorrectedMs:
      repeat.totalBlockingMs - (loadBlockingPerFrameMs * repeat.durationMs) / frameIntervalMs,
    framesSkippedShare: repeat.framesSkipped / framesIn(repeat),
  };
}

function summarizeExecutor(blocks: Block[], loadBlockingPerFrameMs: number) {
  const values = blocks.flatMap((block) =>
    block.repeats.map((repeat) =>
      metricValues(repeat, loadBlockingPerFrameMs, block.frameInterval.medianMs),
    ),
  );
  const metrics = Object.fromEntries(
    METRIC_NAMES.map((metric) => [metric, estimateMedian(values.map((value) => value[metric]))]),
  ) as Record<MetricName, Estimate>;
  const hashes = [
    ...new Set(blocks.flatMap((block) => block.repeats.flatMap((repeat) => repeat.hash ?? []))),
  ].sort();
  return {
    level: blocks[0]!.level,
    executorId: blocks[0]!.executorId,
    repeats: values.length,
    durations: values.map((value) => value.durationMs),
    hashes,
    metrics,
  };
}

function summarizeScenario(blocks: Block[], executorIds: string[], frameIntervalMs: number) {
  const baselineRepeats = blocks
    .filter((block) => block.level === Level.Baseline)
    .flatMap((block) => block.repeats);
  if (baselineRepeats.length === 0) throw new Error(`${blocks[0]!.scenarioId} has no baseline block`);
  const loadBlockingPerFrameMs = median(
    baselineRepeats.map((repeat) => repeat.totalBlockingMs / Math.max(1, framesIn(repeat) - 1)),
  );
  const noiseFloorMs = median(baselineRepeats.map((repeat) => repeat.maxBlockingMs));
  const blockingThresholdMs = Math.max(noiseFloorMs, frameIntervalMs);

  const executors = [BASELINE_ID, ...executorIds]
    .map((executorId) => blocks.filter((block) => block.executorId === executorId))
    .filter((executorBlocks) => executorBlocks.length > 0)
    .map((executorBlocks) => summarizeExecutor(executorBlocks, loadBlockingPerFrameMs));
  const reference = executors.find((executor) => executor.level === Level.Reference);
  const referenceHash = reference?.hashes.length === 1 ? reference.hashes[0] : undefined;
  const durationThresholdMs = reference
    ? DURATION_DIFFERENCE_SHARE * reference.metrics.durationMs.median
    : 0;

  const rows = executors.map(({ durations, ...executor }) => ({
    ...executor,
    hashMatchesReference:
      executor.hashes.length === 0 ||
      (executor.hashes.length === 1 && executor.hashes[0] === referenceHash),
    durationRatioToReference:
      reference && executor.level !== Level.Baseline
        ? estimateRatio(durations, reference.durations)
        : null,
    verdicts:
      reference && executor.level > Level.Reference
        ? VERDICT_METRICS.map((metric) => {
            const threshold = metric === 'durationMs' ? durationThresholdMs : blockingThresholdMs;
            const medianDifference = executor.metrics[metric].median - reference.metrics[metric].median;
            const intervalsDisjoint = disjoint(
              executor.metrics[metric].interval,
              reference.metrics[metric].interval,
            );
            return {
              metric,
              medianDifference,
              threshold,
              intervalsDisjoint,
              different: intervalsDisjoint && Math.abs(medianDifference) > threshold,
            };
          })
        : [],
  }));

  return {
    scenarioId: blocks[0]!.scenarioId,
    volume: blocks[0]!.volume,
    parameters: blocks[0]!.parameters,
    loadBlockingPerFrameMs,
    noiseFloorMs,
    blockingThresholdMs,
    durationThresholdMs,
    rows,
  };
}

function qualityCheck(name: string, value: number, threshold: number) {
  return { name, value, threshold, satisfied: value <= threshold };
}

export function summarize(protocols: Protocol[]) {
  const first = protocols[0]!;
  const blocks = protocols.flatMap((protocol) => protocol.blocks);
  const frameIntervalMs = median(blocks.map((block) => block.frameInterval.medianMs));
  const scenarioIds = [...new Set(blocks.map((block) => block.scenarioId))];
  return {
    runLabel: first.config.runLabel,
    generatedAt: new Date().toISOString(),
    mode: first.mode,
    environment: first.environment,
    inputSeed: first.config.inputSeed,
    orderSeeds: protocols.map((protocol) => protocol.config.orderSeed),
    runIds: protocols.map((protocol) => protocol.runId),
    blocks: blocks.length,
    frameIntervalMs,
    bootstrap: { resamples: BOOTSTRAP_RESAMPLES, seed: BOOTSTRAP_SEED, confidenceLevel: CONFIDENCE_LEVEL },
    quality: [
      qualityCheck(
        'frameIntervalRangeMs',
        Math.max(...blocks.map((block) => block.frameInterval.interquartileRangeMs)),
        FRAME_INTERVAL_RANGE_SHARE * frameIntervalMs,
      ),
      qualityCheck(
        'measuredFrameShareDeviation',
        Math.max(...blocks.map((block) => Math.abs(block.calibration.measuredFrameShare - TARGET_FRAME_SHARE))),
        CALIBRATION_TOLERANCE * TARGET_FRAME_SHARE,
      ),
    ],
    scenarios: scenarioIds.map((scenarioId) =>
      summarizeScenario(
        blocks.filter((block) => block.scenarioId === scenarioId),
        first.config.executorIds,
        frameIntervalMs,
      ),
    ),
  };
}
