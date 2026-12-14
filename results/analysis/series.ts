import { readdir, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { Protocol } from '../../core/src/types';
import { SCHEMA_VERSION } from '../../core/src/runner/protocol';
import { FRAME_INTERVAL_RANGE_SHARE } from './thresholds';

export function browserSignature(userAgent: string): string {
  return userAgent.replace(/(\d+)\.[\d.]+/g, '$1');
}

function requireSame(field: string, values: { source: string; value: unknown }[]): void {
  const first = values[0]!;
  for (const current of values) {
    if (JSON.stringify(current.value) !== JSON.stringify(first.value)) {
      throw new Error(
        `not poolable: ${field} differs between ${first.source} (${JSON.stringify(first.value)}) and ${current.source} (${JSON.stringify(current.value)})`,
      );
    }
  }
}

export async function readSeries(directory: string): Promise<Protocol[]> {
  const names = (await readdir(directory)).filter((name) => /^protocol-.+\.json$/.test(name)).sort();
  if (names.length === 0) throw new Error(`no protocol files in ${directory}`);
  const protocols: Protocol[] = [];
  for (const name of names) {
    const protocol = JSON.parse(await readFile(join(directory, name), 'utf8')) as Protocol;
    if (protocol.schemaVersion !== SCHEMA_VERSION) {
      throw new Error(`${name} has schema version ${protocol.schemaVersion}, supported is ${SCHEMA_VERSION}`);
    }
    if (protocol.config.runLabel !== basename(directory)) {
      throw new Error(`${name} has run label ${protocol.config.runLabel}, not the directory name`);
    }
    protocols.push(protocol);
  }
  const runs = protocols.map((protocol) => ({ source: protocol.runId, protocol }));
  requireSame('mode', runs.map(({ source, protocol }) => ({ source, value: protocol.mode })));
  requireSame(
    'environment',
    runs.map(({ source, protocol }) => ({
      source,
      value: { ...protocol.environment, userAgent: browserSignature(protocol.environment.userAgent) },
    })),
  );
  const blocks = protocols.flatMap((protocol) =>
    protocol.blocks.map((block) => ({ source: `${protocol.runId} ${block.scenarioId} ${block.executorId}`, block })),
  );
  for (const scenarioId of new Set(blocks.map(({ block }) => block.scenarioId))) {
    requireSame(
      `${scenarioId} volume and parameters`,
      blocks
        .filter(({ block }) => block.scenarioId === scenarioId)
        .map(({ source, block }) => ({ source, value: [block.volume, block.parameters] })),
    );
  }
  const firstFrameIntervalMs = blocks[0]!.block.frameInterval.medianMs;
  for (const { source, block } of blocks) {
    if (Math.abs(block.frameInterval.medianMs - firstFrameIntervalMs) > FRAME_INTERVAL_RANGE_SHARE * firstFrameIntervalMs) {
      throw new Error(
        `not poolable: frame interval of ${source} is ${block.frameInterval.medianMs.toFixed(2)} ms, the first block has ${firstFrameIntervalMs.toFixed(2)} ms`,
      );
    }
  }
  return protocols;
}
