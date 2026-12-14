import type { Block, BlockSpec, Environment } from '../types';
import { calibrateLoad } from '../load/calibrate';
import { probeFrameInterval } from '../measure/frame-interval';
import { findExecutor } from '../executors';
import { schedulerYieldAvailable } from '../executors/scheduler';
import { findScenario } from '../scenarios';
import { BASELINE_ID, runBaselineBlock, runScenarioBlock } from './block';

declare global {
  interface Window {
    relentBench?: {
      runOneBlock(spec: BlockSpec): Promise<Block>;
      captureEnvironment(): Environment;
    };
  }
}

export async function runOneBlock(spec: BlockSpec): Promise<Block> {
  const frameInterval = await probeFrameInterval();
  const conditions = { frameInterval, calibration: calibrateLoad(frameInterval.medianMs) };
  const scenario = findScenario(spec.scenarioId);
  return spec.executorId === BASELINE_ID
    ? runBaselineBlock(scenario, conditions)
    : runScenarioBlock(scenario, findExecutor(spec.executorId), spec.inputSeed, conditions);
}

export function captureEnvironment(): Environment {
  return {
    userAgent: navigator.userAgent,
    hardwareConcurrency: navigator.hardwareConcurrency,
    schedulerYieldAvailable,
  };
}
