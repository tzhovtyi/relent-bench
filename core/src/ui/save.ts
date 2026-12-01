import type { Protocol } from '../types';

const ENDPOINT = '/protocol';
const RESPONSE_SNIPPET_LENGTH = 200;

export interface SaveOutcome {
  path: string;
  downloaded: boolean;
  reason?: string;
}

function download(protocol: Protocol): SaveOutcome {
  const name = `protocol-${protocol.runId}.json`;
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(protocol, null, 2)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
  return { path: `${protocol.config.runLabel}/${name}`, downloaded: true };
}

export async function saveProtocol(protocol: Protocol): Promise<SaveOutcome> {
  try {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(protocol, null, 2),
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(
        `${response.status} ${text.slice(0, RESPONSE_SNIPPET_LENGTH)}`,
      );
    }
    const body = JSON.parse(text) as { path: string };
    return { path: body.path, downloaded: false };
  } catch (error) {
    return { ...download(protocol), reason: String(error) };
  }
}
