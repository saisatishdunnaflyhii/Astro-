import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OpenCodeRuntime } from './opencode';

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'astro-oc-'))));
afterEach(async () => {
  await new Promise((r) => setTimeout(r, 500));
  rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 150 });
});

/** A stand-in for the opencode CLI: runs `body` with the prompt from stdin available as `prompt`. */
const fake = (body: string) => {
  const file = join(dir, 'fake.mjs');
  writeFileSync(
    file,
    `let prompt='';process.stdin.on('data',d=>prompt+=d);process.stdin.on('end',()=>{${body}});`,
  );
  return new OpenCodeRuntime({ command: process.execPath, args: [file] });
};
const request = (over = {}) => ({
  cwd: dir,
  system: 'SYS',
  prompt: 'PROMPT',
  tools: [],
  signal: new AbortController().signal,
  canUseTool: async () => 'deny' as const,
  askUser: async () => null,
  ...over,
});

describe('OpenCodeRuntime', () => {
  it('joins the text events and sends the system and user prompt on stdin', async () => {
    const rt = fake(
      `console.log(JSON.stringify({type:'step_start'}));` +
        `console.log(JSON.stringify({type:'text',part:{type:'text',text:'saw:'+prompt.replace(/\\s+/g,' ')}}));` +
        `console.log(JSON.stringify({type:'text',part:{type:'text',text:' done'}}));`,
    );
    const text = await rt.run(request());
    expect(text).toContain('SYS');
    expect(text).toContain('PROMPT');
    expect(text.endsWith(' done')).toBe(true);
  });

  it('denies editing, shell and web access to the child through its config', async () => {
    const rt = fake(
      `console.log(JSON.stringify({type:'text',part:{text:process.env.OPENCODE_CONFIG_CONTENT}}));`,
    );
    const config = JSON.parse(await rt.run(request()));
    expect(config.permission).toMatchObject({ edit: 'deny', bash: 'deny', webfetch: 'deny' });
  });

  it('does not pass Astro internals to the child', async () => {
    process.env['ASTRO_BACKEND_TOKEN'] = 'secret-token-value';
    try {
      const rt = fake(
        `console.log(JSON.stringify({type:'text',part:{text:String(process.env.ASTRO_BACKEND_TOKEN)}}));`,
      );
      expect(await rt.run(request())).toBe('undefined');
    } finally {
      delete process.env['ASTRO_BACKEND_TOKEN'];
    }
  });

  it('turns an error event into a short readable error without response headers', async () => {
    const rt = fake(
      `console.log(JSON.stringify({type:'error',error:{name:'APIError',data:{message:'User not found.',statusCode:401,responseHeaders:{'set-cookie':'SECRETCOOKIE'}}}}));`,
    );
    const error = await rt.run(request()).catch((e: Error) => e);
    expect((error as Error).message).toContain('User not found.');
    expect((error as Error).message).not.toContain('SECRETCOOKIE');
  });

  it('fails clearly when it exits without any text', async () => {
    await expect(fake(`process.exit(3)`).run(request())).rejects.toThrow(/exited with code 3/);
  });

  it('stops when aborted', async () => {
    const c = new AbortController();
    const rt = fake(`setTimeout(()=>{},60000)`);
    const p = rt.run(request({ signal: c.signal })).catch((e: Error) => e);
    setTimeout(() => c.abort(), 300);
    expect(((await p) as Error).message).toMatch(/abort/i);
  });
});
