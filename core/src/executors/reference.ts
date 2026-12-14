import { Level } from '../types';
import type { Executor } from '../types';

export const reference: Executor = {
  id: 'reference',
  level: Level.Reference,
  run: async (scenario, input) => scenario.plain(input),
};
