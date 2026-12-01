import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Connect, Plugin } from 'vite';

const ENDPOINT = '/protocol';
const SAFE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9.-]*$/;

export const rawDirectory = join(
  dirname(fileURLToPath(import.meta.url)),
  'results',
  'raw',
);

function readBody(request: Connect.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });
}

export function protocolPath(runLabel: string, runId: string): string {
  for (const segment of [runLabel, runId]) {
    if (!SAFE_SEGMENT.test(segment)) {
      throw new Error(`not a safe path segment: ${JSON.stringify(segment)}`);
    }
  }
  return join(rawDirectory, runLabel, `protocol-${runId}.json`);
}

export function protocolStore(): Plugin {
  return {
    name: 'relent-bench-protocol-store',
    configureServer(server) {
      server.middlewares.use(ENDPOINT, (request, response, next) => {
        if (request.method !== 'POST') {
          next();
          return;
        }
        void (async () => {
          try {
            const text = await readBody(request);
            const protocol = JSON.parse(text) as {
              runId?: string;
              config?: { runLabel?: string };
            };
            if (typeof protocol.runId !== 'string' || typeof protocol.config?.runLabel !== 'string') {
              throw new Error('protocol lacks runId or config.runLabel');
            }
            const path = protocolPath(protocol.config.runLabel, protocol.runId);
            await mkdir(dirname(path), { recursive: true });
            await writeFile(path, text, { encoding: 'utf8', flag: 'wx' });
            response.statusCode = 201;
            response.setHeader('content-type', 'application/json');
            response.end(JSON.stringify({ path: relative(rawDirectory, path) }));
          } catch (error) {
            response.statusCode = 400;
            response.setHeader('content-type', 'application/json');
            response.end(JSON.stringify({ error: String(error) }));
          }
        })();
      });
    },
  };
}
