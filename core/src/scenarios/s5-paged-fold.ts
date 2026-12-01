import { Form, ScenarioId } from '../types';
import type { ExternalWait, Scenario } from '../types';
import { hexWord } from '../determinism/digest';
import { mulberry32 } from '../determinism/random';
import { makeValue } from './s2-fold';

export interface PageSource {
  pageCount: number;
  request(index: number): Promise<void>;
  received(): number[];
}

const PAGE_SIZE = 2_000_000;
const DELAY_MS = 4;
const VOLUME = 10_000_000;

function makeInput(seed: number, volume: number): PageSource {
  if (volume % PAGE_SIZE !== 0) {
    throw new Error(`volume ${volume} is not a multiple of page size ${PAGE_SIZE}`);
  }
  const random = mulberry32(seed);
  const pages: number[][] = [];
  for (let start = 0; start < volume; start += PAGE_SIZE) {
    const page = new Array<number>(PAGE_SIZE);
    for (let index = 0; index < PAGE_SIZE; index += 1) page[index] = makeValue(random);
    pages.push(page);
  }
  let delivered: number[] = [];
  return {
    pageCount: pages.length,
    request: (index) =>
      new Promise((resolve) => {
        setTimeout(() => {
          delivered = pages[index]!;
          resolve();
        }, DELAY_MS);
      }),
    received: () => delivered,
  };
}

async function plain(source: PageSource): Promise<number> {
  let total = 0;
  for (let index = 0; index < source.pageCount; index += 1) {
    await source.request(index);
    for (const value of source.received()) {
      if ((value & 1) === 0) total = (total + Math.imul(value, value)) >>> 0;
    }
  }
  return total;
}

function* generator(source: PageSource): Generator<ExternalWait, number, void> {
  let total = 0;
  for (let index = 0; index < source.pageCount; index += 1) {
    yield source.request(index);
    for (const value of source.received()) {
      if ((value & 1) === 0) total = (total + Math.imul(value, value)) >>> 0;
      yield;
    }
  }
  return total;
}

export const s5PagedFold: Scenario<PageSource, number> = {
  id: ScenarioId.S5,
  volume: VOLUME,
  parameters: { pageSize: PAGE_SIZE, delayMs: DELAY_MS },
  makeInput,
  hash: hexWord,
  forms: {
    [Form.Plain]: plain,
    [Form.Generator]: generator,
  },
};
