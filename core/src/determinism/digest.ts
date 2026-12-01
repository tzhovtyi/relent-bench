const OFFSET_BASIS = 0x811c9dc5 | 0;
const PRIME = 0x01000193;
const HEX_DIGITS_PER_WORD = 8;

export function hexWord(value: number): string {
  return (value >>> 0).toString(16).padStart(HEX_DIGITS_PER_WORD, '0');
}

export function checksum32(values: Iterable<number>): string {
  let state = OFFSET_BASIS;
  for (const value of values) state = Math.imul(state ^ value, PRIME);
  return hexWord(state);
}
