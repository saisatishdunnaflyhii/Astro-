import { describe, expect, it } from 'vitest';
import { childEnv } from './env';

describe('childEnv', () => {
  it('drops Astro internals and the Electron node switch but keeps the rest', () => {
    const out = childEnv({
      PATH: '/bin',
      ELECTRON_RUN_AS_NODE: '1',
      ASTRO_BACKEND_TOKEN: 'secret',
      ASTRO_DATA_DIR: 'x',
      HOME: '/h',
    });
    expect(out).toEqual({ PATH: '/bin', HOME: '/h' });
  });
});
