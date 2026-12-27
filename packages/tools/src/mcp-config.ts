import { existsSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface McpServerInput {
  name: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
}
export interface McpServerInfo {
  name: string;
  type: 'stdio' | 'http';
  command?: string;
  args?: string[];
  url?: string;
  envKeys: string[];
}

interface McpFile {
  mcpServers?: Record<
    string,
    { command?: string; args?: string[]; env?: Record<string, string>; type?: string; url?: string }
  >;
  [key: string]: unknown;
}

const FILE = '.mcp.json';

async function read(root: string): Promise<McpFile> {
  const path = join(root, FILE);
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(await readFile(path, 'utf8')) as McpFile;
  } catch {
    throw new Error(`${FILE} is not valid JSON; fix it by hand first`);
  }
}

export async function listMcpServers(root: string): Promise<McpServerInfo[]> {
  const servers = (await read(root)).mcpServers ?? {};
  return Object.entries(servers).map(([name, s]) => ({
    name,
    type: s.url ? 'http' : 'stdio',
    ...(s.command ? { command: s.command } : {}),
    ...(s.args ? { args: s.args } : {}),
    ...(s.url ? { url: s.url } : {}),
    envKeys: Object.keys(s.env ?? {}),
  }));
}

/** Edits the project's .mcp.json, which Claude Code reads. Adding a server is the user's decision; its tools still need approval. */
export async function addMcpServer(root: string, input: McpServerInput): Promise<void> {
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(input.name))
    throw new Error('The server name may only use letters, numbers, - and _');
  if (Boolean(input.command) === Boolean(input.url))
    throw new Error('Give either a command or a url, not both');
  if (input.url && !input.url.startsWith('https://'))
    throw new Error('A server url must use https');
  const file = await read(root);
  const servers = (file.mcpServers ??= {});
  if (servers[input.name]) throw new Error(`A server named ${input.name} already exists`);
  servers[input.name] = input.url
    ? { type: 'http', url: input.url }
    : {
        command: input.command,
        ...(input.args?.length ? { args: input.args } : {}),
        ...(input.env && Object.keys(input.env).length ? { env: input.env } : {}),
      };
  await writeFile(join(root, FILE), `${JSON.stringify(file, null, 2)}\n`);
}

export async function removeMcpServer(root: string, name: string): Promise<void> {
  const file = await read(root);
  if (!file.mcpServers?.[name]) throw new Error(`There is no server named ${name}`);
  delete file.mcpServers[name];
  if (Object.keys(file.mcpServers).length === 0 && Object.keys(file).length === 1)
    await rm(join(root, FILE));
  else await writeFile(join(root, FILE), `${JSON.stringify(file, null, 2)}\n`);
}
