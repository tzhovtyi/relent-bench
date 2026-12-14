import type { Protocol } from '../types';

export function downloadProtocol(protocol: Protocol): string {
  const name = `protocol-${protocol.runId}.json`;
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(protocol, null, 2)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
  return name;
}
