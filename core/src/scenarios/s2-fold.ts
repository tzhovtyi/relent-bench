import type { ExternalWait, Scenario } from '../types';
import { mulberry32 } from '../determinism/random';
import { hexWord } from '../determinism/digest';

const WORD = 2 ** 32;
const VOLUME = 10_000_000;

export function makeValue(random: () => number): number {
  return (random() * WORD) >>> 0;
}

function makeInput(seed: number): number[] {
  const random = mulberry32(seed);
  const values = new Array<number>(VOLUME);
  for (let index = 0; index < VOLUME; index += 1) {
    values[index] = makeValue(random);
  }
  return values;
}

function plain(values: number[]): number {
  let total = 0;
  for (const value of values) {
    if ((value & 1) === 0) total = (total + Math.imul(value, value)) >>> 0;
  }
  return total;
}

function* generator(values: number[]): Generator<ExternalWait, number, void> {
  let total = 0;
  for (const value of values) {
    if ((value & 1) === 0) total = (total + Math.imul(value, value)) >>> 0;
    yield;
  }
  return total;
}

export const s2Fold: Scenario<number[], number> = {
  id: 'S2',
  volume: VOLUME,
  parameters: {},
  makeInput,
  hash: hexWord,
  plain,
  generator,
};
