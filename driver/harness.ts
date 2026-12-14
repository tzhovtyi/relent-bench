import { chromium } from 'playwright';
import type { Page } from 'playwright';
import { createServer } from 'vite';

const LAUNCH_ARGUMENTS = [
  '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
];

export interface Harness {
  pageUrl: string;
  page: Page;
  close(): Promise<void>;
}

export async function startHarness(): Promise<Harness> {
  const server = await createServer({ configFile: 'vite.config.ts' });
  await server.listen();
  try {
    const pageUrl = server.resolvedUrls?.local[0];
    if (pageUrl === undefined) throw new Error('development server reported no local address');
    const browser = await chromium.launch({ headless: false, args: LAUNCH_ARGUMENTS });
    const page = await browser.newPage();
    return {
      pageUrl,
      page,
      close: async () => {
        await browser.close();
        await server.close();
      },
    };
  } catch (error) {
    await server.close();
    throw error;
  }
}
