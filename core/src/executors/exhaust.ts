import { Level } from '../types';
import type { Executor } from '../types';

export const exhaust: Executor = {
  id: 'exhaust',
  level: Level.Exhaust,
  run: async (scenario, input) => {
    const iterator = scenario.generator(input);
    let step = iterator.next();
    while (!step.done) {
      if (step.value !== undefined) await step.value;
      step = iterator.next();
    }
    return step.value;
  },
};
