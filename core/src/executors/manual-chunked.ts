import { Level } from '../types';
import type { Executor } from '../types';
import { sleep } from '../sleep';

const STEPS_PER_CHUNK = 20_000;

export const manualChunked: Executor = {
  id: `manual-chunked-${STEPS_PER_CHUNK}`,
  level: Level.ManualChunked,
  run: async (scenario, input) => {
    const iterator = scenario.generator(input);
    for (;;) {
      await sleep(0);
      for (let index = 0; index < STEPS_PER_CHUNK; index += 1) {
        const step = iterator.next();
        if (step.done) return step.value;
        if (step.value !== undefined) await step.value;
      }
    }
  },
};
