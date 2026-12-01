const FNV_OFFSET_BASIS = 0x811c9dc5 | 0;
const FNV_PRIME = 0x01000193;
const DIGEST_LENGTH = 8;

export function fnv1a(text: string): string {
  let state = FNV_OFFSET_BASIS;
  for (let i = 0; i < text.length; i += 1) {
    state ^= text.charCodeAt(i);
    state = Math.imul(state, FNV_PRIME);
  }
  return (state >>> 0).toString(16).padStart(DIGEST_LENGTH, "0");
}
