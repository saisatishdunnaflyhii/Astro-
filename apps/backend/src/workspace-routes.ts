import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import type { ProjectRegistry } from '@astro/storage';
import {
  addMcpServer,
  listDir,
  listMcpServers,
  removeMcpServer,
  listTables,
  queryDatabase,
  safeResolve,
  readText,
  prepareRelease,
  rollbackRelease,
  checkForUpdate,
  detectTestCommand,
  runAudit,
  runTests,
  sendRequest,
  writeText,
  type TerminalService,
} from '@astro/tools';
import type { JobManager } from './jobs';

type Send = (res: ServerResponse, status: number, body: unknown) => void;
type ReadBody = (req: IncomingMessage) => Promise<unknown>;

export interface WorkspaceDeps {
  projects: ProjectRegistry;
  terminals: TerminalService;
  jobs: JobManager;
  send: Send;
  readBody: ReadBody;
}

const content = z.object({ content: z.string().max(5_000_000) });
const input = z.object({ data: z.string().max(100_000) });
const size = z.object({
  cols: z.number().int().min(2).max(500),
  rows: z.number().int().min(1).max(200),
});

const releaseBody = z.object({
  bump: z.enum(['patch', 'minor', 'major']),
  notes: z.array(z.string().max(500)).max(100),
});
const httpBody = z.object({
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
  url: z.string().max(4000),
  headers: z.record(z.string(), z.string()).optional(),
  body: z.string().max(1_000_000).optional(),
});
const dbQuery = z.object({ path: z.string().max(1000), sql: z.string().max(10_000) });
const mcpBody = z.object({
  name: z.string().max(60),
  command: z.string().max(500).optional(),
  args: z.array(z.string().max(500)).max(50).optional(),
  url: z.string().max(2000).optional(),
});

function startJob(
  { jobs, send }: WorkspaceDeps,
  res: ServerResponse,
  kind: 'tests' | 'audit',
  projectId: string,
  work: (signal: AbortSignal) => Promise<unknown>,
): void {
  try {
    send(res, 202, jobs.start({ kind, projectId }, work));
  } catch (error) {
    send(res, 409, { error: error instanceof Error ? error.message : 'already running' });
  }
}

/** Files, terminals and tests. Returns false when the path is not one of these routes. */
export async function handleWorkspace(
  deps: WorkspaceDeps,
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<boolean> {
  const { projects, terminals, jobs, send, readBody } = deps;
  const method = req.method ?? 'GET';
  const relPath = url.searchParams.get('path') ?? '';

  if (url.pathname === '/v1/http' && method === 'POST') {
    const parsed = httpBody.safeParse(await readBody(req));
    if (!parsed.success) return (send(res, 400, { error: 'invalid request' }), true);
    try {
      send(res, 200, await sendRequest(parsed.data));
    } catch (error) {
      send(res, 400, { error: error instanceof Error ? error.message : 'request failed' });
    }
    return true;
  }

  if (url.pathname === '/v1/update-check' && method === 'POST') {
    const parsed = z.object({ current: z.string().max(50) }).safeParse(await readBody(req));
    const feed = process.env['ASTRO_UPDATE_URL'];
    if (!parsed.success) return (send(res, 400, { error: 'invalid request' }), true);
    if (!feed) return (send(res, 400, { error: 'No update feed is configured' }), true);
    try {
      send(res, 200, await checkForUpdate(parsed.data.current, feed));
    } catch (error) {
      send(res, 400, { error: error instanceof Error ? error.message : 'update check failed' });
    }
    return true;
  }

  const job = /^\/v1\/jobs(?:\/([\w-]+)(\/cancel)?)?$/.exec(url.pathname);
  if (job) {
    const [, id, cancel] = job;
    if (!id && method === 'GET') send(res, 200, jobs.list());
    else if (id && !cancel && method === 'GET') {
      const found = jobs.get(id);
      if (found) send(res, 200, found);
      else send(res, 404, { error: 'job not found' });
    } else if (id && cancel && method === 'POST') {
      if (!jobs.get(id)) send(res, 404, { error: 'job not found' });
      else if (jobs.cancel(id)) send(res, 200, jobs.get(id));
      else send(res, 409, { error: 'job is not running' });
    } else send(res, 405, { error: 'method not allowed' });
    return true;
  }

  const db = /^\/v1\/projects\/([\w-]+)\/db\/(tables|query)$/.exec(url.pathname);
  if (db) {
    const project = (await projects.list()).find((p) => p.id === db[1]);
    if (!project) return (send(res, 404, { error: 'project not found' }), true);
    try {
      if (db[2] === 'tables' && method === 'GET')
        send(res, 200, listTables(await safeResolve(project.root, relPath)));
      else if (db[2] === 'query' && method === 'POST') {
        const parsed = dbQuery.safeParse(await readBody(req));
        if (!parsed.success) send(res, 400, { error: 'path and sql are required' });
        else
          send(
            res,
            200,
            queryDatabase(await safeResolve(project.root, parsed.data.path), parsed.data.sql),
          );
      } else send(res, 405, { error: 'method not allowed' });
    } catch (error) {
      send(res, 400, { error: error instanceof Error ? error.message : 'invalid request' });
    }
    return true;
  }

  const mcp = /^\/v1\/projects\/([\w-]+)\/mcp$/.exec(url.pathname);
  if (mcp) {
    const project = (await projects.list()).find((p) => p.id === mcp[1]);
    if (!project) return (send(res, 404, { error: 'project not found' }), true);
    try {
      if (method === 'GET') send(res, 200, await listMcpServers(project.root));
      else if (method === 'POST') {
        const parsed = mcpBody.safeParse(await readBody(req));
        if (!parsed.success) return (send(res, 400, { error: 'invalid server' }), true);
        await addMcpServer(project.root, parsed.data);
        send(res, 201, await listMcpServers(project.root));
      } else if (method === 'DELETE') {
        await removeMcpServer(project.root, url.searchParams.get('name') ?? '');
        send(res, 200, await listMcpServers(project.root));
      } else send(res, 405, { error: 'method not allowed' });
    } catch (error) {
      send(res, 400, { error: error instanceof Error ? error.message : 'invalid request' });
    }
    return true;
  }

  const fileRoute =
    /^\/v1\/projects\/([\w-]+)\/(files|file|terminals|tests|release|release\/rollback|audit)$/.exec(
      url.pathname,
    );
  if (fileRoute) {
    const project = (await projects.list()).find((p) => p.id === fileRoute[1]);
    if (!project) return (send(res, 404, { error: 'project not found' }), true);
    try {
      if (fileRoute[2] === 'files' && method === 'GET')
        send(res, 200, await listDir(project.root, relPath));
      else if (fileRoute[2] === 'file' && method === 'GET')
        send(res, 200, { content: await readText(project.root, relPath) });
      else if (fileRoute[2] === 'file' && method === 'PUT') {
        const parsed = content.safeParse(await readBody(req));
        if (!parsed.success) send(res, 400, { error: 'content must be text' });
        else {
          await writeText(project.root, relPath, parsed.data.content);
          send(res, 200, { ok: true });
        }
      } else if (fileRoute[2] === 'tests' && method === 'GET') {
        const last = jobs.latest('tests', project.id);
        send(res, 200, last?.status === 'done' ? last.result : null);
      } else if (fileRoute[2] === 'tests' && method === 'POST') {
        if (!detectTestCommand(project.root))
          throw new Error('This project has no test script in package.json');
        startJob(deps, res, 'tests', project.id, (signal) => runTests(project.root, signal));
      } else if (fileRoute[2] === 'release' && method === 'POST') {
        const parsed = releaseBody.safeParse(await readBody(req));
        if (!parsed.success) send(res, 400, { error: 'bump must be patch, minor or major' });
        else
          send(res, 200, await prepareRelease(project.root, parsed.data.bump, parsed.data.notes));
      } else if (fileRoute[2] === 'audit' && method === 'POST') {
        startJob(deps, res, 'audit', project.id, () => runAudit(project.root));
      } else if (fileRoute[2] === 'release/rollback' && method === 'POST') {
        await rollbackRelease(project.root);
        send(res, 200, { ok: true });
      } else if (fileRoute[2] === 'terminals' && method === 'POST')
        send(res, 201, { id: terminals.open(project.root) });
      else send(res, 405, { error: 'method not allowed' });
    } catch (error) {
      send(res, 400, { error: error instanceof Error ? error.message : 'invalid request' });
    }
    return true;
  }

  const term = /^\/v1\/terminals\/([\w-]+)(?:\/(output|input|resize))?$/.exec(url.pathname);
  if (!term) return false;
  try {
    const [, id, action] = term;
    if (!action && method === 'DELETE') {
      terminals.close(id!);
      send(res, 200, { ok: true });
    } else if (action === 'output' && method === 'GET') {
      send(res, 200, terminals.read(id!, Number(url.searchParams.get('after') ?? 0) || 0));
    } else if (action === 'input' && method === 'POST') {
      const parsed = input.safeParse(await readBody(req));
      if (!parsed.success) return (send(res, 400, { error: 'invalid input' }), true);
      terminals.write(id!, parsed.data.data);
      send(res, 200, { ok: true });
    } else if (action === 'resize' && method === 'POST') {
      const parsed = size.safeParse(await readBody(req));
      if (!parsed.success) return (send(res, 400, { error: 'invalid size' }), true);
      terminals.resize(id!, parsed.data.cols, parsed.data.rows);
      send(res, 200, { ok: true });
    } else send(res, 405, { error: 'method not allowed' });
  } catch (error) {
    send(res, 404, { error: error instanceof Error ? error.message : 'terminal not found' });
  }
  return true;
}
