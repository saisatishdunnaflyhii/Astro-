import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { isAbsolute } from 'node:path';
import { stat } from 'node:fs/promises';
import { WebSocketServer } from 'ws';
import { z } from 'zod';
import { Orchestrator, type Executor, type Run } from '@astro/orchestrator';
import type { AgentId } from '@astro/shared';
import { FileStore, ProjectRegistry } from '@astro/storage';
import { TerminalService } from '@astro/tools';
import { JobManager } from './jobs';
import { handleWorkspace } from './workspace-routes';

export interface BackendOptions {
  dataDir: string;
  token: string;
  executors: Record<AgentId, Executor>;
}

const createRun = z.object({
  projectRoot: z.string().refine(isAbsolute, 'projectRoot must be an absolute path'),
  brief: z.string().trim().min(1).max(20_000),
  permissionMode: z.enum(['review', 'auto']).optional(),
});
const createProject = z.object({
  root: z.string().min(1),
  name: z.string().trim().min(1).max(100).optional(),
  create: z.boolean().optional(),
});
const answer = z.object({ approved: z.boolean(), feedback: z.string().max(5_000).optional() });

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};
const readBody = async (req: IncomingMessage): Promise<unknown> => {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 1_000_000) throw new Error('body too large');
    chunks.push(chunk as Buffer);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
};

export interface Backend {
  server: Server;
  orchestrator: Orchestrator;
  lastActivity(): number;
  isBusy(): Promise<boolean>;
  listen(port?: number): Promise<number>;
  close(): Promise<void>;
}

type Authorize = (req: IncomingMessage, url: URL) => boolean;

interface Services {
  orchestrator: Orchestrator;
  projects: ProjectRegistry;
  terminals: TerminalService;
  jobs: JobManager;
  authorized: Authorize;
}

function summariseRun(run: Run) {
  return {
    id: run.id,
    projectRoot: run.projectRoot,
    brief: run.brief.slice(0, 200),
    phase: run.phase,
    paused: run.paused,
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
    failure: run.failure,
    waiting: run.approvals.map((a) => a.kind),
  };
}

async function handle(
  { orchestrator, projects, terminals, jobs, authorized }: Services,
  req: IncomingMessage,
  res: ServerResponse,
) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  try {
    if (!authorized(req, url)) return send(res, 401, { error: 'unauthorized' });
    const method = req.method ?? 'GET';
    const path = url.pathname;
    if (path === '/v1/health')
      return send(res, 200, {
        ok: true,
        pid: process.pid,
        rssMb: Math.round(process.memoryUsage().rss / 1048576),
      });

    if (path === '/v1/dashboard' && method === 'GET')
      return send(res, 200, {
        backend: {
          pid: process.pid,
          rssMb: Math.round(process.memoryUsage().rss / 1048576),
          uptimeSec: Math.round(process.uptime()),
        },
        projects: await projects.list(),
        runs: (await orchestrator.listRuns()).map(summariseRun),
        jobs: jobs.list(),
      });

    if (await handleWorkspace({ projects, terminals, jobs, send, readBody }, req, res, url)) return;

    if (path === '/v1/projects') {
      if (method === 'GET') return send(res, 200, await projects.list());
      if (method !== 'POST') return send(res, 405, { error: 'method not allowed' });
      const parsed = createProject.safeParse(await readBody(req));
      if (!parsed.success)
        return send(res, 400, { error: parsed.error.issues[0]?.message ?? 'invalid' });
      const { root, name, create } = parsed.data;
      try {
        const project = create
          ? await projects.create(root, name ?? 'project')
          : await projects.import(root);
        return send(res, 201, project);
      } catch (error) {
        return send(res, 400, {
          error: error instanceof Error ? error.message : 'invalid project',
        });
      }
    }

    if (path === '/v1/runs') {
      if (method === 'GET') return send(res, 200, await orchestrator.listRuns());
      if (method !== 'POST') return send(res, 405, { error: 'method not allowed' });
      const parsed = createRun.safeParse(await readBody(req));
      if (!parsed.success)
        return send(res, 400, { error: parsed.error.issues[0]?.message ?? 'invalid' });
      const folder = await stat(parsed.data.projectRoot).catch(() => null);
      if (!folder?.isDirectory())
        return send(res, 400, { error: 'projectRoot: folder does not exist' });
      return send(res, 201, await orchestrator.startRun(parsed.data));
    }

    const approval = /^\/v1\/approvals\/([\w-]+)$/.exec(path);
    if (approval && method === 'POST') {
      const parsed = answer.safeParse(await readBody(req));
      if (!parsed.success) return send(res, 400, { error: 'invalid answer' });
      try {
        await orchestrator.resolveApproval(approval[1]!, parsed.data);
      } catch {
        return send(res, 404, { error: 'approval not found' });
      }
      return send(res, 200, { ok: true });
    }

    const run = /^\/v1\/runs\/([\w-]+)(?:\/(events|pause|resume|stop))?$/.exec(path);
    if (run) {
      const [, id, action] = run;
      const found = await orchestrator.getRun(id!);
      if (!found) return send(res, 404, { error: 'run not found' });
      if (!action)
        return method === 'GET'
          ? send(res, 200, found)
          : send(res, 405, { error: 'method not allowed' });
      if (action === 'events')
        return send(
          res,
          200,
          await orchestrator.getEvents(id!, Number(url.searchParams.get('after') ?? 0) || 0),
        );
      if (method !== 'POST') return send(res, 405, { error: 'method not allowed' });
      await orchestrator[action as 'pause' | 'resume' | 'stop'](id!);
      return send(res, 200, await orchestrator.getRun(id!));
    }
    send(res, 404, { error: 'not found' });
  } catch (error) {
    send(res, error instanceof SyntaxError ? 400 : 500, {
      error: error instanceof Error ? error.message : 'error',
    });
  }
}

export function createBackend(options: BackendOptions): Backend {
  const orchestrator = new Orchestrator({
    store: new FileStore(options.dataDir),
    executors: options.executors,
  });
  const authorized = (req: IncomingMessage, url: URL) =>
    req.headers.authorization === `Bearer ${options.token}` ||
    url.searchParams.get('token') === options.token;

  const projects = new ProjectRegistry(options.dataDir);
  const terminals = new TerminalService();
  const jobs = new JobManager(options.dataDir);
  let lastActivity = Date.now();
  const server = createServer((req, res) => {
    lastActivity = Date.now();
    void handle({ orchestrator, projects, terminals, jobs, authorized }, req, res);
  });

  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/v1/events' || !authorized(req, url)) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const timer = setInterval(async () => {
        for (const run of await orchestrator.listRuns())
          ws.send(JSON.stringify({ type: 'run', run }));
      }, 500);
      ws.on('close', () => clearInterval(timer));
    });
  });

  return {
    server,
    orchestrator,
    lastActivity: () => lastActivity,
    /** True while an agent is working or a client is connected over the websocket. */
    isBusy: async () =>
      wss.clients.size > 0 ||
      jobs.hasRunning() ||
      (await orchestrator.listRuns()).some(
        (r) =>
          ![
            'completed',
            'failed',
            'stopped',
            'awaiting_plan_approval',
            'awaiting_release_approval',
          ].includes(r.phase) && !r.paused,
      ),
    listen: async (port = 0) => {
      await orchestrator.restore();
      await jobs.load();
      return new Promise((resolve) =>
        server.listen(port, '127.0.0.1', () =>
          resolve((server.address() as { port: number }).port),
        ),
      );
    },
    close: () =>
      new Promise((resolve) => {
        void terminals.closeAll();
        for (const client of wss.clients) client.terminate();
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
