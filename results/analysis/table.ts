import { renderTable } from '../../core/src/ui/table';
import { METRIC_NAMES } from './summarize';
import type { Aggregate, ScenarioAggregate } from './summarize';
import type { Estimate } from './statistics';
import { browserSignature } from './series';

function formatEstimate(estimate: Estimate | null, decimals: number): string {
  if (!estimate) return '';
  const { median, interval } = estimate;
  return `${median.toFixed(decimals)} [${interval.low.toFixed(decimals)};${interval.high.toFixed(decimals)}]`;
}

function renderScenario(scenario: ScenarioAggregate): string {
  const parameters = Object.keys(scenario.parameters).length === 0 ? '' : `, ${JSON.stringify(scenario.parameters)}`;
  const rows = scenario.rows.map((row) => [
    String(row.level),
    row.executorId,
    String(row.repeats),
    ...METRIC_NAMES.map((metric) =>
      formatEstimate(row.metrics[metric], metric === 'framesSkippedShare' ? 3 : 1),
    ),
    formatEstimate(row.durationRatioToReference, 2),
    row.hashes.join(','),
    row.hashMatchesReference ? '' : 'hash mismatch',
  ]);
  return [
    `${scenario.scenarioId}, volume ${scenario.volume}${parameters}`,
    `load blocking per frame ${scenario.loadBlockingPerFrameMs.toFixed(2)} ms, noise floor ${scenario.noiseFloorMs.toFixed(2)} ms`,
    '',
    renderTable(['level', 'executor', 'repeats', ...METRIC_NAMES, 'ratioToReference', 'hash', 'note'], rows),
  ].join('\n');
}

function renderVerdicts(scenario: ScenarioAggregate): string {
  const rows = scenario.rows.flatMap((row) =>
    row.verdicts.map((verdict) => [
      row.executorId,
      verdict.metric,
      verdict.medianDifference.toFixed(1),
      verdict.threshold.toFixed(1),
      verdict.intervalsDisjoint ? 'yes' : 'no',
      verdict.different ? 'different' : 'not established',
    ]),
  );
  if (rows.length === 0) return '';
  return [
    `${scenario.scenarioId}: threshold rule against reference`,
    '',
    renderTable(['executor', 'metric', 'medianDifference', 'threshold', 'intervalsDisjoint', 'verdict'], rows),
  ].join('\n');
}

function renderHeader(aggregate: Aggregate): string {
  const { environment, bootstrap } = aggregate;
  return [
    `series ${aggregate.runLabel}, mode ${aggregate.mode}, runs ${aggregate.runIds.length}, blocks ${aggregate.blocks}, frame interval ${aggregate.frameIntervalMs.toFixed(2)} ms`,
    `input seed ${aggregate.inputSeed}, order seeds ${aggregate.orderSeeds.join(', ')}`,
    `${browserSignature(environment.userAgent)}, hardwareConcurrency ${environment.hardwareConcurrency}, scheduler.yield ${environment.schedulerYieldAvailable ? 'available' : 'absent'}`,
    `median interval: percentile bootstrap, ${bootstrap.resamples} resamples, seed ${bootstrap.seed}, level ${bootstrap.confidenceLevel}`,
  ].join('\n');
}

function renderQuality(aggregate: Aggregate): string {
  const rows = aggregate.quality.map((check) => [
    check.name,
    check.value.toFixed(3),
    check.threshold.toFixed(3),
    check.satisfied ? 'within' : 'OUTSIDE',
  ]);
  return ['run quality', '', renderTable(['check', 'value', 'threshold', 'verdict'], rows)].join('\n');
}

export function renderAggregate(aggregate: Aggregate): string {
  return [
    renderHeader(aggregate),
    renderQuality(aggregate),
    ...aggregate.scenarios.flatMap((scenario) => [renderScenario(scenario), renderVerdicts(scenario)]),
  ]
    .filter((part) => part !== '')
    .join('\n\n');
}
