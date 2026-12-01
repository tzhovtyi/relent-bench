import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { readSeries } from './series';
import { summarize } from './summarize';
import { renderAggregate } from './table';

const SUMMARY_NAME = 'summary.json';

async function main(): Promise<void> {
  const [directoryArgument, ...flags] = process.argv.slice(2);
  if (!directoryArgument) {
    throw new Error('usage: npm run analyze -- results/raw/<run-label> [--json]');
  }
  const directory = resolve(directoryArgument);
  const aggregate = summarize(await readSeries(directory));
  const text = `${JSON.stringify(aggregate, null, 2)}\n`;
  await writeFile(join(directory, SUMMARY_NAME), text, 'utf8');
  process.stdout.write(flags.includes('--json') ? text : `${renderAggregate(aggregate)}\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`${String(error)}\n`);
  process.exitCode = 1;
});
