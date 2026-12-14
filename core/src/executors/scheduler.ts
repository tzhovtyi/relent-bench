import { Level } from '../types';
import type { Executor } from '../types';
import { sleep } from '../sleep';

declare const scheduler: { yield?: () => Promise<void> };

export const schedulerYieldAvailable =
  typeof scheduler === 'object' && typeof scheduler.yield === 'function';

const BUDGET_MS = 4;
const STEPS_PER_CLOCK_READ = 8;

function budgetedExecutor(mechanism: string, yieldToMain: () => Promise<void>): Executor {
  return {
    id: `budget-${BUDGET_MS}ms-steps-${STEPS_PER_CLOCK_READ}-${mechanism}`,
    level: Level.Evaluated,
    run: async (scenario, input) => {
      const iterator = scenario.generator(input);
      let deadline = performance.now() + BUDGET_MS;
      for (;;) {
        for (let index = 0; index < STEPS_PER_CLOCK_READ; index += 1) {
          const step = iterator.next();
          if (step.done) return step.value;
          if (step.value !== undefined) await step.value;
        }
        if (performance.now() >= deadline) {
          await yieldToMain();
          deadline = performance.now() + BUDGET_MS;
        }
      }
    },
  };
}

export const budgetedPriorityYield = budgetedExecutor('yield', () => {
  if (!schedulerYieldAvailable) throw new Error('scheduler.yield is unavailable');
  return scheduler.yield!();
});

export const budgetedTimeout = budgetedExecutor('timeout', () => sleep(0));
