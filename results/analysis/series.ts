import { readdir, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { Protocol } from '../../core/src/types';
import { FRAME_INTERVAL_RANGE_SHARE, SUPPORTED_SCHEMA_VERSION } from './thresholds';

const PROTOCOL_PATTERN = /^protocol-.+\.json$/;

export interface Series {
  directory: string;
  runLabel: string;
  protocols: Protocol[];
}

export function browserSignature(userAgent: string): string {
  return userAgent.replace(/(\d+)\.[\d.]+/g, '$1');
}

function requireIdentical(
  protocols: Protocol[],
  field: string,
  read: (protocol: Protocol) => unknown,
): void {
  const first = JSON.stringify(read(protocols[0]!));
  for (const protocol of protocols) {
    const current = JSON.stringify(read(protocol));
    if (current !== first) {
      throw new Error(
        `protocols are not poolable: ${field} differs between ${protocols[0]!.runId} (${first}) and ${protocol.runId} (${current})`,
      );
    }
  }
}

function requireSameFrameInterval(protocols: Protocol[]): void {
  const first = protocols[0]!.frameInterval.medianMs;
  for (const protocol of protocols) {
    const current = protocol.frameInterval.medianMs;
    if (Math.abs(current - first) > FRAME_INTERVAL_RANGE_SHARE * first) {
      throw new Error(
        `protocols are not poolable: frame interval differs between ${protocols[0]!.runId} (${first.toFixed(2)} ms) and ${protocol.runId} (${current.toFixed(2)} ms)`,
      );
    }
  }
}

export async function readSeries(directory: string): Promise<Series> {
  const names = (await readdir(directory)).filter((name) => PROTOCOL_PATTERN.test(name)).sort();
  if (names.length === 0) throw new Error(`no protocol files in ${directory}`);
  const protocols: Protocol[] = [];
  for (const name of names) {
    protocols.push(JSON.parse(await readFile(join(directory, name), 'utf8')) as Protocol);
  }
  for (const protocol of protocols) {
    if (protocol.schemaVersion !== SUPPORTED_SCHEMA_VERSION) {
      throw new Error(
        `protocol ${protocol.runId} has schema version ${protocol.schemaVersion}, supported is ${SUPPORTED_SCHEMA_VERSION}`,
      );
    }
  }
  requireIdentical(protocols, 'environment', (protocol) => ({
    ...protocol.environment,
    userAgent: browserSignature(protocol.environment.userAgent),
  }));
  requireSameFrameInterval(protocols);
  const runLabel = protocols[0]!.config.runLabel;
  if (runLabel !== basename(directory)) {
    throw new Error(
      `run label ${runLabel} does not match directory name ${basename(directory)}`,
    );
  }
  return { directory, runLabel, protocols };
}
