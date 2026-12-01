import { BlockKind, Level } from '../../core/src/types';
import type { Block, Protocol, RepeatMetrics, ScenarioId } from '../../core/src/types';
import { quantile } from '../../core/src/measure/metrics';
import { CALIBRATION_TOLERANCE, TARGET_FRAME_SHARE } from '../../core/src/load/calibrate';
import { METRIC_NAMES } from './aggregate';
import type {
  Aggregate,
  AggregateRow,
  HashCheck,
  MetricName,
  MetricValues,
  QualityCheck,
  RatioSummary,
  ScenarioAggregate,
  Verdict,
} from './aggregate';
import { bootstrapRatioInterval, describe, disjoint } from './statistics';
import type { Distribution } from './statistics';
import type { Series } from './series';
import {
  BOOTSTRAP_RESAMPLES,
  BOOTSTRAP_SEED,
  CONFIDENCE_LEVEL,
  DURATION_DIFFERENCE_SHARE,
  FRAME_INTERVAL_RANGE_SHARE,
} from './thresholds';

const VERDICT_METRICS: MetricName[] = [
  'durationMs',
  'maxBlockingMs',
  'totalBlockingCorrectedMs',
];

interface GroupedBlock {
  level: Level;
  executorId: string | null;
  volume: number;
  parameters: Record<string, number>;
  blocks: { runId: string; block: Block }[];
}

function intervalsIn(repeat: RepeatMetrics): number {
  return Math.max(1, repeat.framesExpected - 1);
}

function blockingPerFrame(repeats: RepeatMetrics[]): number {
  return quantile(
    repeats.map((repeat) => repeat.totalBlockingMs / intervalsIn(repeat)),
    0.5,
  );
}

function derive(
  repeat: RepeatMetrics,
  loadBlockingPerFrameMs: number,
  frameIntervalMs: number,
): MetricValues {
  const loadContributionMs = (loadBlockingPerFrameMs * repeat.durationMs) / frameIntervalMs;
  return {
    durationMs: repeat.durationMs,
    maxBlockingMs: repeat.maxBlockingMs,
    totalBlockingMs: repeat.totalBlockingMs,
    totalBlockingCorrectedMs: repeat.totalBlockingMs - loadContributionMs,
    framesSkipped: repeat.framesSkipped,
    framesSkippedShare: repeat.framesSkipped / repeat.framesExpected,
  };
}

function summarizeMetrics(values: MetricValues[]): Record<MetricName, Distribution> {
  return Object.fromEntries(
    METRIC_NAMES.map((metric) => [metric, describe(values.map((value) => value[metric]))]),
  ) as Record<MetricName, Distribution>;
}

function hashCheck(blocks: Block[], referenceHash: string | null): HashCheck | null {
  const values = [
    ...new Set(
      blocks.flatMap((block) =>
        block.kind === BlockKind.Scenario ? block.repeats.map((repeat) => repeat.hash) : [],
      ),
    ),
  ].sort();
  if (values.length === 0) return null;
  return {
    values,
    matchesReference: referenceHash !== null && values.length === 1 && values[0] === referenceHash,
  };
}

function groupBlocks(
  protocols: Protocol[],
  scenarioId: ScenarioId,
  executorIds: string[],
): GroupedBlock[] {
  const grouped = new Map<string, GroupedBlock>();
  for (const protocol of protocols) {
    for (const block of protocol.blocks) {
      if (block.scenarioId !== scenarioId) continue;
      const executorId = block.kind === BlockKind.Baseline ? null : block.executorId;
      const key = executorId ?? BlockKind.Baseline;
      const level = block.kind === BlockKind.Baseline ? Level.Baseline : block.level;
      const volume = block.kind === BlockKind.Baseline ? 0 : block.volume;
      const parameters = block.kind === BlockKind.Baseline ? {} : block.parameters;
      const existing = grouped.get(key);
      if (!existing) {
        grouped.set(key, {
          level,
          executorId,
          volume,
          parameters,
          blocks: [{ runId: protocol.runId, block }],
        });
        continue;
      }
      if (
        existing.volume !== volume ||
        JSON.stringify(existing.parameters) !== JSON.stringify(parameters)
      ) {
        throw new Error(
          `blocks are not poolable: ${scenarioId}/${key} differs in volume or parameters between runs`,
        );
      }
      existing.blocks.push({ runId: protocol.runId, block });
    }
  }
  return [...grouped.values()].sort(
    (left, right) =>
      left.level - right.level ||
      executorIds.indexOf(left.executorId!) - executorIds.indexOf(right.executorId!),
  );
}

function verdictsAgainstReference(
  metrics: Record<MetricName, Distribution>,
  reference: Record<MetricName, Distribution> | null,
  blockingThresholdMs: number,
  durationThresholdMs: number,
): Verdict[] {
  if (!reference) return [];
  return VERDICT_METRICS.map((metric) => {
    const threshold = metric === 'durationMs' ? durationThresholdMs : blockingThresholdMs;
    const medianDifference = metrics[metric].median - reference[metric].median;
    const intervalsDisjoint = disjoint(
      metrics[metric].medianInterval,
      reference[metric].medianInterval,
    );
    return {
      metric,
      medianDifference,
      threshold,
      intervalsDisjoint,
      different: intervalsDisjoint && Math.abs(medianDifference) > threshold,
    };
  });
}

function summarizeScenario(
  protocols: Protocol[],
  scenarioId: ScenarioId,
  executorIds: string[],
  frameIntervalMs: number,
): ScenarioAggregate {
  const grouped = groupBlocks(protocols, scenarioId, executorIds);
  const baseline = grouped.find((group) => group.level === Level.Baseline);
  if (!baseline) throw new Error(`scenario ${scenarioId} has no baseline block`);
  const baselineRepeats = baseline.blocks.flatMap(({ block }) => block.repeats);
  const loadBlockingPerFrameMs = blockingPerFrame(baselineRepeats);
  const noiseFloorMs = quantile(
    baselineRepeats.map((repeat) => repeat.maxBlockingMs),
    0.5,
  );
  const blockingThresholdMs = Math.max(noiseFloorMs, frameIntervalMs);

  const tagged = new Map<GroupedBlock, MetricValues[]>();
  for (const group of grouped) {
    tagged.set(
      group,
      group.blocks.flatMap(({ block }) =>
        block.repeats.map((repeat) => derive(repeat, loadBlockingPerFrameMs, frameIntervalMs)),
      ),
    );
  }

  const referenceGroup = grouped.find((group) => group.level === Level.Reference);
  const referenceRepeats = referenceGroup ? tagged.get(referenceGroup)! : null;
  const referenceMetrics = referenceRepeats ? summarizeMetrics(referenceRepeats) : null;
  const referenceHash = referenceGroup
    ? (hashCheck(
        referenceGroup.blocks.map(({ block }) => block),
        null,
      )?.values[0] ?? null)
    : null;
  const durationThresholdMs = referenceMetrics
    ? DURATION_DIFFERENCE_SHARE * referenceMetrics.durationMs.median
    : 0;

  const rows: AggregateRow[] = grouped.map((group) => {
    const repeats = tagged.get(group)!;
    const metrics = summarizeMetrics(repeats);
    const hash = hashCheck(
      group.blocks.map(({ block }) => block),
      referenceHash,
    );
    const durationRatioToReference: RatioSummary | null =
      referenceRepeats && referenceMetrics && group.level !== Level.Baseline
        ? {
            median: metrics.durationMs.median / referenceMetrics.durationMs.median,
            interval: bootstrapRatioInterval(
              repeats.map((repeat) => repeat.durationMs),
              referenceRepeats.map((repeat) => repeat.durationMs),
            ),
          }
        : null;
    return {
      level: group.level,
      executorId: group.executorId,
      repeats: repeats.length,
      hash,
      metrics,
      durationRatioToReference,
      verdicts:
        group.level === Level.Reference || group.level === Level.Baseline
          ? []
          : verdictsAgainstReference(
              metrics,
              referenceMetrics,
              blockingThresholdMs,
              durationThresholdMs,
            ),
    };
  });

  const measured = grouped.find((group) => group.level !== Level.Baseline);
  return {
    scenarioId,
    volume: measured?.volume ?? 0,
    parameters: measured?.parameters ?? {},
    loadBlockingPerFrameMs,
    noiseFloorMs,
    blockingThresholdMs,
    durationThresholdMs,
    rows,
  };
}

function measuredScenarioIds(protocols: Protocol[]): ScenarioId[] {
  return [
    ...new Set(protocols.flatMap((protocol) => protocol.config.scenarioIds)),
  ];
}

function qualityChecks(protocols: Protocol[], frameIntervalMs: number): QualityCheck[] {
  const frameIntervalRangeMs = Math.max(
    ...protocols.map((protocol) => protocol.frameInterval.interquartileRangeMs),
  );
  const loadShareDeviation = Math.max(
    ...protocols.map((protocol) =>
      Math.abs(protocol.calibration.measuredFrameShare - TARGET_FRAME_SHARE),
    ),
  );
  return [
    {
      name: 'frameIntervalRangeMs',
      value: frameIntervalRangeMs,
      threshold: FRAME_INTERVAL_RANGE_SHARE * frameIntervalMs,
      satisfied: frameIntervalRangeMs <= FRAME_INTERVAL_RANGE_SHARE * frameIntervalMs,
    },
    {
      name: 'measuredFrameShareDeviation',
      value: loadShareDeviation,
      threshold: CALIBRATION_TOLERANCE * TARGET_FRAME_SHARE,
      satisfied: loadShareDeviation <= CALIBRATION_TOLERANCE * TARGET_FRAME_SHARE,
    },
  ];
}

export function summarize(series: Series): Aggregate {
  const { protocols } = series;
  const frameIntervalMs = quantile(
    protocols.map((protocol) => protocol.frameInterval.medianMs),
    0.5,
  );
  const { orderSeed, scenarioIds, ...sharedConfig } = protocols[0]!.config;
  const measuredScenarios = measuredScenarioIds(protocols);
  return {
    runLabel: series.runLabel,
    generatedAt: new Date().toISOString(),
    config: {
      ...sharedConfig,
      scenarioIds: measuredScenarios,
      orderSeeds: protocols.map((protocol) => protocol.config.orderSeed),
    },
    environment: protocols[0]!.environment,
    runs: protocols.map((protocol) => ({
      runId: protocol.runId,
      startedAt: protocol.startedAt,
      frameIntervalMs: protocol.frameInterval.medianMs,
      frameIntervalRangeMs: protocol.frameInterval.interquartileRangeMs,
      calibration: protocol.calibration,
    })),
    frameIntervalMs,
    bootstrap: {
      resamples: BOOTSTRAP_RESAMPLES,
      seed: BOOTSTRAP_SEED,
      confidenceLevel: CONFIDENCE_LEVEL,
    },
    quality: qualityChecks(protocols, frameIntervalMs),
    scenarios: measuredScenarios.map((scenarioId) =>
      summarizeScenario(
        protocols,
        scenarioId,
        protocols[0]!.config.executorIds,
        frameIntervalMs,
      ),
    ),
  };
}
