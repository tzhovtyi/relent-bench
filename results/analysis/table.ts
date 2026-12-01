import { BlockKind } from '../../core/src/types';
import { renderTable } from '../../core/src/ui/table';
import type { Aggregate, MetricName, RatioSummary, ScenarioAggregate } from './aggregate';
import type { Distribution } from './statistics';
import { browserSignature } from './series';

const DECIMALS = 1;
const RATIO_DECIMALS = 2;
const SHARE_DECIMALS = 3;

const ROW_METRICS: MetricName[] = [
  'durationMs',
  'maxBlockingMs',
  'totalBlockingCorrectedMs',
  'framesSkippedShare',
];

function decimalsFor(metric: MetricName): number {
  return metric === 'framesSkippedShare' ? SHARE_DECIMALS : DECIMALS;
}

function withInterval(summary: Distribution, decimals: number): string {
  return `${summary.median.toFixed(decimals)} [${summary.medianInterval.low.toFixed(decimals)};${summary.medianInterval.high.toFixed(decimals)}]`;
}

function ratio(summary: RatioSummary | null): string {
  if (!summary) return '';
  return `${summary.median.toFixed(RATIO_DECIMALS)} [${summary.interval.low.toFixed(RATIO_DECIMALS)};${summary.interval.high.toFixed(RATIO_DECIMALS)}]`;
}

function renderScenario(scenario: ScenarioAggregate): string {
  const rows = scenario.rows.map((row) => [
    String(row.level),
    row.executorId ?? BlockKind.Baseline,
    String(row.repeats),
    ...ROW_METRICS.map((metric) => withInterval(row.metrics[metric], decimalsFor(metric))),
    ratio(row.durationRatioToReference),
    row.hash === null ? '' : row.hash.values.join(','),
    row.hash === null || row.hash.matchesReference ? '' : 'hash mismatch',
  ]);
  return [
    `${scenario.scenarioId}, volume ${scenario.volume}${
      Object.keys(scenario.parameters).length === 0
        ? ''
        : `, ${JSON.stringify(scenario.parameters)}`
    }`,
    `load blocking per frame ${scenario.loadBlockingPerFrameMs.toFixed(2)} ms, noise floor ${scenario.noiseFloorMs.toFixed(2)} ms`,
    '',
    renderTable(
      ['level', 'executor', 'repeats', ...ROW_METRICS, 'ratioToReference', 'hash', 'note'],
      rows,
    ),
  ].join('\n');
}

function renderVerdicts(scenario: ScenarioAggregate): string {
  const rows = scenario.rows.flatMap((row) =>
    row.verdicts.map((verdict) => [
      row.executorId ?? BlockKind.Baseline,
      verdict.metric,
      verdict.medianDifference.toFixed(DECIMALS),
      verdict.threshold.toFixed(DECIMALS),
      verdict.intervalsDisjoint ? 'yes' : 'no',
      verdict.different ? 'different' : 'not established',
    ]),
  );
  if (rows.length === 0) return '';
  return [
    `${scenario.scenarioId}: threshold rule against reference`,
    '',
    renderTable(
      ['executor', 'metric', 'medianDifference', 'threshold', 'intervalsDisjoint', 'verdict'],
      rows,
    ),
  ].join('\n');
}

function renderHeader(aggregate: Aggregate): string {
  const calibration = aggregate.runs
    .map((run) => run.calibration.measuredFrameShare.toFixed(SHARE_DECIMALS))
    .join(', ');
  return [
    `series ${aggregate.runLabel}, runs ${aggregate.runs.length}, frame interval ${aggregate.frameIntervalMs.toFixed(2)} ms`,
    `input seed ${aggregate.config.inputSeed}, order seeds ${aggregate.config.orderSeeds.join(', ')}`,
    `load share per run ${calibration}`,
    `${browserSignature(aggregate.environment.userAgent)}, hardwareConcurrency ${aggregate.environment.hardwareConcurrency}, scheduler.yield ${aggregate.environment.schedulerYieldAvailable ? 'available' : 'absent'}`,
    `median interval: percentile bootstrap, ${aggregate.bootstrap.resamples} resamples, seed ${aggregate.bootstrap.seed}, level ${aggregate.bootstrap.confidenceLevel}`,
  ].join('\n');
}

function renderQuality(aggregate: Aggregate): string {
  return [
    'run quality',
    '',
    renderTable(
      ['check', 'value', 'threshold', 'verdict'],
      aggregate.quality.map((check) => [
        check.name,
        check.value.toFixed(SHARE_DECIMALS),
        check.threshold.toFixed(SHARE_DECIMALS),
        check.satisfied ? 'within' : 'OUTSIDE',
      ]),
    ),
  ].join('\n');
}

export function renderAggregate(aggregate: Aggregate): string {
  return [
    renderHeader(aggregate),
    renderQuality(aggregate),
    ...aggregate.scenarios.flatMap((scenario) => [
      renderScenario(scenario),
      renderVerdicts(scenario),
    ]),
  ]
    .filter((part) => part !== '')
    .join('\n\n');
}
