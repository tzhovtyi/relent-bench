export class CancelledError extends Error {
  constructor() {
    super("cancelled");
    this.name = "CancelledError";
  }
}

// Scheduling API is not in every lib.dom.d.ts yet, hence the local declaration
declare const scheduler: { yield?: () => Promise<void> } | undefined;

export async function yieldToMain(): Promise<void> {
  if (typeof scheduler === "object" && typeof scheduler?.yield === "function") {
    await scheduler.yield();
    return;
  }
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

export async function run<T>(
  gen: Generator<void, T, void>,
  opts: { signal: AbortSignal; budgetMs?: number; checkEvery?: number },
): Promise<T> {
  const { signal, budgetMs = 40, checkEvery = 8 } = opts;

  while (true) {
    const deadline = performance.now() + budgetMs;
    do {
      for (let n = 0; n < checkEvery; n++) {
        const step = gen.next();
        if (step.done) return step.value;
      }
    } while (performance.now() < deadline);

    await yieldToMain();
    if (signal.aborted) {
      gen.return(undefined as T);
      throw new CancelledError();
    }
  }
}

function* processLargeCSV(): Generator<void, void, void> {
  // task body: yield between chunks of work
}

const myHardTask = () => {};

// runTask(myHardTask); // impossible because of the run-to-completion principle
// a generator that yields control itself is needed:
export const example = { processLargeCSV, myHardTask };
