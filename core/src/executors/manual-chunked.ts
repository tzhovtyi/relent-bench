import { Form, Level } from '../types';
import type { Executor } from '../types';

const STEPS_PER_CHUNK = 20_000;

function nextMacrotask(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

export const manualChunked: Executor<Form.Generator> = {
  id: `manual-chunked-${STEPS_PER_CHUNK}`,
  level: Level.ManualChunked,
  form: Form.Generator,
  run: async (implementation, input) => {
    const iterator = implementation(input);
    for (;;) {
      await nextMacrotask();
      for (let index = 0; index < STEPS_PER_CHUNK; index += 1) {
        const step = iterator.next();
        if (step.done) return step.value;
        if (step.value !== undefined) await step.value;
      }
    }
  },
};
