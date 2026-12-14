import { Level } from '../types';
import type { AnyScenario, Block, BlockConditions, Executor, Repeat } from '../types';
import { startLoad } from '../load/background';
import { nextFrames, recordFrames } from '../measure/frames';
import { bracket, frameMetrics } from '../measure/metrics';
import { sleep } from '../sleep';

export const BASELINE_ID = 'baseline';

const WARMUP_REPEATS = 2;
const RECORDED_REPEATS = 9;
const BASELINE_REPEAT_MS = 1000;
const SETTLE_FRAMES = 2;

async function measureWhile<Result>(
  conditions: BlockConditions,
  action: () => Promise<Result>,
): Promise<{ repeat: Repeat; result: Result }> {
  const stopFrames = recordFrames();
  const stopLoad = startLoad(conditions.calibration.iterations);
  await nextFrames(SETTLE_FRAMES);
  const start = performance.now();
  const result = await action();
  const end = performance.now();
  await nextFrames(SETTLE_FRAMES);
  stopLoad();
  const frameTimestamps = stopFrames();
  return {
    repeat: {
      ...frameMetrics(bracket(frameTimestamps, start, end), conditions.frameInterval.medianMs),
      durationMs: end - start,
    },
    result,
  };
}

export async function runBaselineBlock(
  scenario: AnyScenario,
  conditions: BlockConditions,
): Promise<Block> {
  const repeats: Repeat[] = [];
  for (let index = 0; index < RECORDED_REPEATS; index += 1) {
    const { repeat } = await measureWhile(conditions, () => sleep(BASELINE_REPEAT_MS));
    repeats.push(repeat);
  }
  return {
    scenarioId: scenario.id,
    executorId: BASELINE_ID,
    level: Level.Baseline,
    volume: scenario.volume,
    parameters: scenario.parameters,
    ...conditions,
    repeats,
  };
}

async function runScenarioRepeat(
  scenario: AnyScenario,
  executor: Executor,
  seed: number,
  conditions: BlockConditions,
): Promise<Repeat> {
  const input = scenario.makeInput(seed);
  const { repeat, result } = await measureWhile(conditions, () => executor.run(scenario, input));
  return { ...repeat, hash: scenario.hash(result) };
}

export async function runScenarioBlock(
  scenario: AnyScenario,
  executor: Executor,
  seed: number,
  conditions: BlockConditions,
): Promise<Block> {
  for (let index = 0; index < WARMUP_REPEATS; index += 1) {
    await runScenarioRepeat(scenario, executor, seed, conditions);
  }
  const repeats: Repeat[] = [];
  for (let index = 0; index < RECORDED_REPEATS; index += 1) {
    repeats.push(await runScenarioRepeat(scenario, executor, seed, conditions));
  }
  return {
    scenarioId: scenario.id,
    executorId: executor.id,
    level: executor.level,
    volume: scenario.volume,
    parameters: scenario.parameters,
    ...conditions,
    repeats,
  };
}
