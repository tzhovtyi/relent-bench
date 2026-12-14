import { parseArgs } from 'node:util';
import type { RunConfig } from '../core/src/types';
import { defaultConfig } from '../core/src/runner/protocol';
import { findScenario } from '../core/src/scenarios';

const USAGE =
  'usage: npm run drive -- --label=<run-label> [--scenario=S4[,S5]] [--input-seed=1] [--order-seed=2]';

function readSeed(text: string | undefined, fallback: number): number {
  if (text === undefined) return fallback;
  const value = Number(text);
  if (!Number.isInteger(value)) throw new Error(`seed is not an integer: ${text}`);
  return value;
}

export function readConfig(argv: string[]): RunConfig {
  const { values } = parseArgs({
    args: argv,
    options: {
      label: { type: 'string' },
      scenario: { type: 'string' },
      'input-seed': { type: 'string' },
      'order-seed': { type: 'string' },
    },
  });
  if (!values.label) throw new Error(USAGE);
  const scenarioIds = values.scenario?.split(',') ?? defaultConfig.scenarioIds;
  scenarioIds.forEach(findScenario);
  return {
    runLabel: values.label,
    scenarioIds,
    executorIds: defaultConfig.executorIds,
    inputSeed: readSeed(values['input-seed'], defaultConfig.inputSeed),
    orderSeed: readSeed(values['order-seed'], defaultConfig.orderSeed),
  };
}
