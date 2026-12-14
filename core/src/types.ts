export type ExternalWait = Promise<void> | undefined;

export interface Scenario<Input, Result> {
  id: string;
  volume: number;
  parameters: Record<string, number>;
  makeInput(seed: number): Input;
  hash(result: Result): string;
  plain(input: Input): Result | Promise<Result>;
  generator(input: Input): Generator<ExternalWait, Result, void>;
}

export type AnyScenario = Scenario<any, any>;

export enum Level {
  Baseline = 0,
  Reference = 1,
  Exhaust = 2,
  ManualChunked = 3,
  Evaluated = 4,
}

export interface Executor {
  id: string;
  level: Level;
  run<Input, Result>(scenario: Scenario<Input, Result>, input: Input): Promise<Result>;
}

export interface RunConfig {
  runLabel: string;
  scenarioIds: string[];
  executorIds: string[];
  inputSeed: number;
  orderSeed: number;
}

export interface FrameIntervalProbe {
  medianMs: number;
  interquartileRangeMs: number;
}

export interface Calibration {
  iterations: number;
  measuredFrameShare: number;
}

export interface BlockConditions {
  frameInterval: FrameIntervalProbe;
  calibration: Calibration;
}

export interface FrameMetrics {
  maxBlockingMs: number;
  totalBlockingMs: number;
  framesRendered: number;
  framesSkipped: number;
}

export interface Repeat extends FrameMetrics {
  durationMs: number;
  hash?: string;
}

export interface BlockSpec {
  scenarioId: string;
  executorId: string;
  inputSeed: number;
}

export interface Block extends BlockConditions {
  scenarioId: string;
  executorId: string;
  level: Level;
  volume: number;
  parameters: Record<string, number>;
  repeats: Repeat[];
}

export interface Environment {
  userAgent: string;
  hardwareConcurrency: number;
  schedulerYieldAvailable: boolean;
}

export interface Protocol {
  schemaVersion: number;
  runId: string;
  startedAt: string;
  mode: 'page' | 'driver';
  config: RunConfig;
  environment: Environment;
  blocks: Block[];
}
