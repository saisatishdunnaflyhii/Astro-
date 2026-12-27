/// <reference types="vite/client" />

interface Window {
  astro: {
    api: {
      request(
        method: string,
        path: string,
        body?: unknown,
      ): Promise<{ status: number; json: unknown }>;
    };
    appInfo(): Promise<{ version: string; electron: string; platform: string }>;
    backend(): Promise<{ running: boolean; pid: number | null; error: string | null }>;
    pickFolder(): Promise<string | null>;
  };
}
