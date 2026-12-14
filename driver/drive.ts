import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Level } from '../core/src/types';
import type { Block, Protocol } from '../core/src/types';
import { median } from '../core/src/measure/metrics';
import { assembleProtocol, planBlocks } from '../core/src/runner/protocol';
import { readConfig } from './arguments';
import { startHarness } from './harness';
import type { Harness } from './harness';

const RAW_DIRECTORY = 'results/raw';
const SAFE_LABEL = /^[A-Za-z0-9][A-Za-z0-9.-]*$/;
const RENDERED_FRAME_SHARE = 0.5;
const BRIDGE_TIMEOUT_MS = 30_000;

async function loadPage(harness: Harness): Promise<void> {
  await harness.page.goto(harness.pageUrl);
  await harness.page.waitForFunction(() => window.relentBench !== undefined, undefined, {
    timeout: BRIDGE_TIMEOUT_MS,
  });
}

function requireRenderedFrames(block: Block): void {
  if (block.level !== Level.Baseline) return;
  const rendered = median(block.repeats.map((repeat) => repeat.framesRendered));
  const expected = median(block.repeats.map((repeat) => repeat.durationMs)) / block.frameInterval.medianMs;
  if (rendered >= RENDERED_FRAME_SHARE * expected) return;
  throw new Error(
    `the ${block.scenarioId} baseline block rendered ${rendered} frames of about ${expected.toFixed(0)}: the window is not being painted, so nothing is being measured`,
  );
}

async function writeProtocol(protocol: Protocol): Promise<string> {
  const directory = join(RAW_DIRECTORY, protocol.config.runLabel);
  const path = join(directory, `protocol-${protocol.runId}.json`);
  await mkdir(directory, { recursive: true });
  await writeFile(path, JSON.stringify(protocol, null, 2), { flag: 'wx' });
  return path;
}

async function main(): Promise<void> {
  const config = readConfig(process.argv.slice(2));
  if (!SAFE_LABEL.test(config.runLabel)) throw new Error(`label is not a safe directory name: ${config.runLabel}`);
  const specs = planBlocks(config);
  const harness = await startHarness();
  try {
    await loadPage(harness);
    const environment = await harness.page.evaluate(() => window.relentBench!.captureEnvironment());
    const startedAt = new Date().toISOString();
    const blocks: Block[] = [];
    for (const [index, spec] of specs.entries()) {
      process.stdout.write(`block ${index + 1} of ${specs.length}: ${spec.scenarioId} ${spec.executorId}\n`);
      await loadPage(harness);
      const block = await harness.page.evaluate((given) => window.relentBench!.runOneBlock(given), spec);
      requireRenderedFrames(block);
      blocks.push(block);
    }
    const path = await writeProtocol(assembleProtocol({ mode: 'driver', startedAt, config, environment, blocks }));
    process.stdout.write(`written to ${path}\n`);
  } finally {
    await harness.close();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${String(error)}\n`);
  process.exitCode = 1;
});
