import type { Block, Protocol, RunConfig } from '../types';
import { assembleProtocol, planBlocks } from './protocol';
import { captureEnvironment, runOneBlock } from './session';

export async function run(config: RunConfig): Promise<Protocol> {
  const startedAt = new Date().toISOString();
  const blocks: Block[] = [];
  for (const spec of planBlocks(config)) {
    blocks.push(await runOneBlock(spec));
  }
  return assembleProtocol({
    mode: 'page',
    startedAt,
    config,
    environment: captureEnvironment(),
    blocks,
  });
}
