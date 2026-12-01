import { BlockKind, Level } from '../types';
import type { Block, Protocol, RepeatMetrics } from '../types';
import { renderTable } from './table';

const PREVIEW_COLUMNS = [
  'durationMs',
  'maxBlockingMs',
  'totalBlockingMs',
  'framesSkipped',
] as const satisfies readonly (keyof RepeatMetrics)[];

const DECIMALS = 1;

function blockLevel(block: Block): Level {
  return block.kind === BlockKind.Baseline ? Level.Baseline : block.level;
}

function blockName(block: Block): string {
  return block.kind === BlockKind.Baseline ? BlockKind.Baseline : block.executorId;
}

function blockHash(block: Block): string {
  if (block.kind === BlockKind.Baseline) return '';
  const distinct = new Set(block.repeats.map((repeat) => repeat.hash));
  return distinct.size === 1 ? [...distinct][0]! : `${distinct.size} distinct`;
}

export function renderMedianPreview(protocol: Protocol): string {
  const rows = protocol.blocks.map((block) => [
    block.scenarioId,
    String(blockLevel(block)),
    blockName(block),
    String(block.repeats.length),
    ...PREVIEW_COLUMNS.map((column) => block.medians[column].toFixed(DECIMALS)),
    blockHash(block),
  ]);
  return renderTable(
    ['scenario', 'level', 'executor', 'repeats', ...PREVIEW_COLUMNS, 'hash'],
    rows,
  );
}
