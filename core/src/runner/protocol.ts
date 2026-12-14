import type { BlockSpec, Protocol, RunConfig } from '../types';
import { executors } from '../executors';
import { scenarios } from '../scenarios';
import { mulberry32, shuffle } from '../determinism/random';
import { BASELINE_ID } from './block';

export const SCHEMA_VERSION = 9;

export const defaultConfig: Omit<RunConfig, 'runLabel'> = {
  scenarioIds: scenarios.map((scenario) => scenario.id),
  executorIds: executors.map((executor) => executor.id),
  inputSeed: 1,
  orderSeed: 2,
};

export function planBlocks(config: RunConfig): BlockSpec[] {
  const spec = (scenarioId: string, executorId: string): BlockSpec => ({
    scenarioId,
    executorId,
    inputSeed: config.inputSeed,
  });
  const baselines = config.scenarioIds.map((scenarioId) => spec(scenarioId, BASELINE_ID));
  const measured = config.scenarioIds.flatMap((scenarioId) =>
    config.executorIds.map((executorId) => spec(scenarioId, executorId)),
  );
  return [...baselines, ...shuffle(measured, mulberry32(config.orderSeed))];
}

export function assembleProtocol(parts: Omit<Protocol, 'schemaVersion' | 'runId'>): Protocol {
  return {
    schemaVersion: SCHEMA_VERSION,
    runId: `${parts.startedAt.replace(/[:.]/g, '-')}-${parts.config.orderSeed}`,
    ...parts,
  };
}
