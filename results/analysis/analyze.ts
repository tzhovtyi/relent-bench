import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { readSeries } from './series';
import { summarize } from './summarize';
import { renderAggregate } from './table';

async function main(): Promise<void> {
  const directoryArgument = process.argv[2];
  if (!directoryArgument) throw new Error('usage: npm run analyze -- results/raw/<run-label>');
  const directory = resolve(directoryArgument);
  const aggregate = summarize(await readSeries(directory));
  await writeFile(join(directory, 'summary.json'), `${JSON.stringify(aggregate, null, 2)}\n`);
  process.stdout.write(`${renderAggregate(aggregate)}\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`${String(error)}\n`);
  process.exitCode = 1;
});
