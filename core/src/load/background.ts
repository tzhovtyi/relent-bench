export const LOAD_FRAME_SHARE = 0.3;

export function startLoad(frameIntervalMs: number): () => void {
  const loadMs = LOAD_FRAME_SHARE * frameIntervalMs;
  let active = true;
  const tick = (): void => {
    if (!active) return;
    const deadline = performance.now() + loadMs;
    while (performance.now() < deadline);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return () => {
    active = false;
  };
}
