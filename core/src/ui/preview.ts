import type { Block, Protocol } from '../types';
import { median } from '../measure/metrics';
import { renderTable } from './table';

const COLUMNS = ['durationMs', 'maxBlockingMs', 'totalBlockingMs', 'framesSkipped'] as const;

function distinctHashes(block: Block): string {
  const distinct = new Set(block.repeats.map((repeat) => repeat.hash ?? ''));
  return distinct.size === 1 ? [...distinct][0]! : `${distinct.size} distinct`;
}

export function renderMedianPreview(protocol: Protocol): string {
  const rows = protocol.blocks.map((block) => [
    block.scenarioId,
    String(block.level),
    block.executorId,
    String(block.repeats.length),
    ...COLUMNS.map((column) => median(block.repeats.map((repeat) => repeat[column])).toFixed(1)),
    distinctHashes(block),
  ]);
  return renderTable(['scenario', 'level', 'executor', 'repeats', ...COLUMNS, 'hash'], rows);
}
