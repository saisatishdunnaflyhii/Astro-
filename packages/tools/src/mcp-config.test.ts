import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addMcpServer, listMcpServers, removeMcpServer } from './mcp-config';

let root: string;
beforeEach(() => (root = mkdtempSync(join(tmpdir(), 'astro-mcp-'))));
afterEach(() => rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

describe('MCP config', () => {
  it('lists nothing when there is no file', async () => {
    expect(await listMcpServers(root)).toEqual([]);
  });

  it('adds a stdio server and lists it', async () => {
    await addMcpServer(root, { name: 'files', command: 'npx', args: ['-y', 'some-mcp'] });
    expect(await listMcpServers(root)).toEqual([
      { name: 'files', type: 'stdio', command: 'npx', args: ['-y', 'some-mcp'], envKeys: [] },
    ]);
    expect(JSON.parse(readFileSync(join(root, '.mcp.json'), 'utf8')).mcpServers.files.command).toBe(
      'npx',
    );
  });

  it('adds an https server', async () => {
    await addMcpServer(root, { name: 'docs', url: 'https://mcp.example.com/sse' });
    expect((await listMcpServers(root))[0]).toMatchObject({
      name: 'docs',
      type: 'http',
      url: 'https://mcp.example.com/sse',
    });
  });

  it('never lists environment values, only their names', async () => {
    await addMcpServer(root, { name: 'x', command: 'node', env: { TOKEN: 'supersecretvalue' } });
    expect(JSON.stringify(await listMcpServers(root))).not.toContain('supersecretvalue');
    expect((await listMcpServers(root))[0]!.envKeys).toEqual(['TOKEN']);
  });

  it('keeps servers and unrelated keys already in the file', async () => {
    writeFileSync(
      join(root, '.mcp.json'),
      JSON.stringify({ other: 1, mcpServers: { a: { command: 'a' } } }),
    );
    await addMcpServer(root, { name: 'b', command: 'b' });
    const file = JSON.parse(readFileSync(join(root, '.mcp.json'), 'utf8'));
    expect(file.other).toBe(1);
    expect(Object.keys(file.mcpServers)).toEqual(['a', 'b']);
  });

  it.each([
    [{ name: '', command: 'x' }, /name/i],
    [{ name: 'bad name!', command: 'x' }, /name/i],
    [{ name: 'a' }, /command or a url/i],
    [{ name: 'a', command: 'x', url: 'https://x' }, /command or a url/i],
    [{ name: 'a', url: 'http://plain.example.com' }, /https/i],
  ])('rejects %j', async (server, message) => {
    await expect(addMcpServer(root, server)).rejects.toThrow(message);
  });

  it('refuses to add the same name twice', async () => {
    await addMcpServer(root, { name: 'a', command: 'x' });
    await expect(addMcpServer(root, { name: 'a', command: 'y' })).rejects.toThrow(/already/i);
  });

  it('removes a server and deletes the file when it was the last one', async () => {
    await addMcpServer(root, { name: 'a', command: 'x' });
    await removeMcpServer(root, 'a');
    expect(await listMcpServers(root)).toEqual([]);
    expect(existsSync(join(root, '.mcp.json'))).toBe(false);
  });

  it('reports an unreadable file instead of overwriting it', async () => {
    writeFileSync(join(root, '.mcp.json'), '{broken');
    await expect(addMcpServer(root, { name: 'a', command: 'x' })).rejects.toThrow(/\.mcp\.json/);
    expect(readFileSync(join(root, '.mcp.json'), 'utf8')).toBe('{broken');
  });
});
