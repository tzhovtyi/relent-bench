import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Block } from '../../core/src/types';
import { median } from '../../core/src/measure/metrics';
import { BASELINE_ID } from '../../core/src/runner/block';
import { readSeries } from './series';

function cell(blocks: Block[], referenceHashes: Set<string>): string {
  const repeats = blocks.flatMap((block) => block.repeats);
  if (repeats.length === 0) return '';
  const totalBlocking = median(repeats.map((repeat) => repeat.totalBlockingMs)).toFixed(1);
  const maxBlocking = median(repeats.map((repeat) => repeat.maxBlockingMs)).toFixed(1);
  const duration = median(repeats.map((repeat) => repeat.durationMs)).toFixed(1);
  const hashMismatch = repeats.some((repeat) => repeat.hash !== undefined && !referenceHashes.has(repeat.hash));
  return `${totalBlocking} / ${maxBlocking} / ${duration}${hashMismatch ? ' hash mismatch' : ''}`;
}

async function main(): Promise<void> {
  const directoryArgument = process.argv[2];
  if (!directoryArgument) throw new Error('usage: npm run analyze -- results/raw/<run-label>');
  const directory = resolve(directoryArgument);
  const protocols = await readSeries(directory);
  const blocks = protocols.flatMap((protocol) => protocol.blocks);
  const scenarioIds = [...new Set(blocks.map((block) => block.scenarioId))];
  const executorIds = [...new Set([BASELINE_ID, ...protocols.flatMap((protocol) => protocol.config.executorIds)])];
  const columns = scenarioIds.map((scenarioId) => {
    const scenarioBlocks = blocks.filter((block) => block.scenarioId === scenarioId);
    const referenceHashes = new Set(
      scenarioBlocks
        .filter((block) => block.executorId === 'reference')
        .flatMap((block) => block.repeats.flatMap((repeat) => repeat.hash ?? [])),
    );
    return (executorId: string) =>
      cell(scenarioBlocks.filter((block) => block.executorId === executorId), referenceHashes);
  });
  const table = [
    `${protocols[0]!.config.runLabel}: totalBlockingMs / maxBlockingMs / durationMs, medians over ${protocols.length} protocol(s)`,
    '',
    `| executor | ${scenarioIds.join(' | ')} |`,
    `| --- |${' --- |'.repeat(scenarioIds.length)}`,
    ...executorIds.map((executorId) => `| ${executorId} | ${columns.map((column) => column(executorId)).join(' | ')} |`),
  ].join('\n');
  await writeFile(join(directory, 'summary.md'), `${table}\n`);
  process.stdout.write(`${table}\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`${String(error)}\n`);
  process.exitCode = 1;
});
