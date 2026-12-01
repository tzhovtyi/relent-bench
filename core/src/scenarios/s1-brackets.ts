import { Form, ScenarioId } from '../types';
import type { ExternalWait, Scenario } from '../types';
import { mulberry32 } from '../determinism/random';
import { checksum32 } from '../determinism/digest';

export interface BracketPair {
  openIndex: number;
  closeIndex: number;
  depth: number;
}

const OPEN = '(';
const CLOSE = ')';
const OPEN_PROBABILITY = 0.5;
const VOLUME = 6_000_000;

function makeInput(seed: number, volume: number): string {
  const random = mulberry32(seed);
  const symbols = new Array<string>(volume);
  for (let index = 0; index < volume; index += 1) {
    symbols[index] = random() < OPEN_PROBABILITY ? OPEN : CLOSE;
  }
  return symbols.join('');
}

function plain(text: string): BracketPair[] {
  const pairs: BracketPair[] = [];
  const openIndices: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === OPEN) {
      openIndices.push(index);
    } else {
      const openIndex = openIndices.pop();
      if (openIndex !== undefined) {
        pairs.push({ openIndex, closeIndex: index, depth: openIndices.length });
      }
    }
  }
  return pairs;
}

function* generator(text: string): Generator<ExternalWait, BracketPair[], void> {
  const pairs: BracketPair[] = [];
  const openIndices: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === OPEN) {
      openIndices.push(index);
    } else {
      const openIndex = openIndices.pop();
      if (openIndex !== undefined) {
        pairs.push({ openIndex, closeIndex: index, depth: openIndices.length });
      }
    }
    yield;
  }
  return pairs;
}

function* pairFields(pairs: BracketPair[]): Generator<number> {
  for (const pair of pairs) {
    yield pair.openIndex;
    yield pair.closeIndex;
    yield pair.depth;
  }
}

export const s1Brackets: Scenario<string, BracketPair[]> = {
  id: ScenarioId.S1,
  volume: VOLUME,
  parameters: {},
  makeInput,
  hash: (pairs) => checksum32(pairFields(pairs)),
  forms: {
    [Form.Plain]: plain,
    [Form.Generator]: generator,
  },
};
