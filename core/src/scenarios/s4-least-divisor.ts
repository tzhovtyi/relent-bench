import type { ExternalWait, Scenario } from '../types';
import { mulberry32 } from '../determinism/random';
import { checksum32 } from '../determinism/digest';

const MINIMUM = 2;
const MAXIMUM = 2 ** 20;
const VOLUME = 1_500_000;

function makeInput(seed: number): number[] {
  const random = mulberry32(seed);
  const values = new Array<number>(VOLUME);
  for (let index = 0; index < VOLUME; index += 1) {
    values[index] = MINIMUM + Math.floor(random() * (MAXIMUM - MINIMUM));
  }
  return values;
}

function leastDivisor(value: number): number {
  const limit = Math.floor(Math.sqrt(value));
  for (let divisor = MINIMUM; divisor <= limit; divisor += 1) {
    if (value % divisor === 0) return divisor;
  }
  return value;
}

function plain(values: number[]): number[] {
  const divisors = new Array<number>(values.length);
  for (let index = 0; index < values.length; index += 1) {
    divisors[index] = leastDivisor(values[index]!);
  }
  return divisors;
}

function* generator(values: number[]): Generator<ExternalWait, number[], void> {
  const divisors = new Array<number>(values.length);
  for (let index = 0; index < values.length; index += 1) {
    divisors[index] = leastDivisor(values[index]!);
    yield;
  }
  return divisors;
}

export const s4LeastDivisor: Scenario<number[], number[]> = {
  id: 'S4',
  volume: VOLUME,
  parameters: { minimum: MINIMUM, maximum: MAXIMUM },
  makeInput,
  hash: checksum32,
  plain,
  generator,
};
