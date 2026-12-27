import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { stubExecutors } from '@astro/orchestrator';
import { createBackend, type Backend } from './server';

describe('backend api', () => {
  let dir: string;
  let backend: Backend;
  let base: string;
  const call = async (method: string, path: string, body?: unknown, token = 'secret') => {
    const res = await fetch(base + path, {
      method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as any };
  };
  const waitFor = async (id: string, phase: string) => {
    for (let i = 0; i < 200; i++) {
      const { json } = await call('GET', `/v1/runs/${id}`);
      if (json.phase === phase) return json;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error(`never reached ${phase}`);
  };

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'astro-be-'));
    backend = createBackend({
      dataDir: join(dir, 'data'),
      token: 'secret',
      executors: stubExecutors(),
    });
    base = `http://127.0.0.1:${await backend.listen()}`;
  });
  afterEach(async () => {
    await backend.close();
    await new Promise((r) => setTimeout(r, 300));
    rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  });

  it('rejects requests without the token', async () => {
    expect((await call('GET', '/v1/health', undefined, 'wrong')).status).toBe(401);
    expect((await call('GET', '/v1/health')).json.ok).toBe(true);
  });

  it('stays within its memory budget when idle', async () => {
    const { json } = await call('GET', '/v1/health');
    expect(json.rssMb).toBeGreaterThan(0);
    expect(json.rssMb).toBeLessThan(400);
  });

  it('validates a new run', async () => {
    expect((await call('POST', '/v1/runs', { brief: 'x' })).status).toBe(400);
    expect((await call('POST', '/v1/runs', { projectRoot: 'rel', brief: 'x' })).status).toBe(400);
    expect(
      (await call('POST', '/v1/runs', { projectRoot: join(dir, 'nope'), brief: 'x' })).status,
    ).toBe(400);
    expect((await call('POST', '/v1/runs', { projectRoot: dir, brief: '  ' })).status).toBe(400);
  });

  it('drives a run through both approvals to completion', async () => {
    const { json: created } = await call('POST', '/v1/runs', {
      projectRoot: dir,
      brief: 'todo app',
    });
    const planned = await waitFor(created.id, 'awaiting_plan_approval');
    await call('POST', `/v1/approvals/${planned.approvals[0].id}`, { approved: true });
    const released = await waitFor(created.id, 'awaiting_release_approval');
    await call('POST', `/v1/approvals/${released.approvals[0].id}`, { approved: true });
    expect((await waitFor(created.id, 'completed')).handoffs).toHaveLength(5);
    expect(
      (await call('GET', `/v1/runs/${created.id}/events?after=0`)).json.length,
    ).toBeGreaterThan(5);
  });

  it('keeps run state on disk so a new backend sees it', async () => {
    const { json: created } = await call('POST', '/v1/runs', {
      projectRoot: dir,
      brief: 'persist',
    });
    await waitFor(created.id, 'awaiting_plan_approval');
    const files = await import('node:fs/promises');
    expect(
      JSON.parse(await files.readFile(join(dir, 'data', 'runs', created.id, 'run.json'), 'utf8'))
        .brief,
    ).toBe('persist');
  });

  it('imports and creates projects and lists them', async () => {
    const imported = await call('POST', '/v1/projects', { root: dir });
    expect(imported.status).toBe(201);
    expect(imported.json.imported).toBe(true);
    const made = await call('POST', '/v1/projects', {
      root: join(dir, 'new-app'),
      name: 'New app',
      create: true,
    });
    expect(made.json.name).toBe('New app');
    expect((await call('GET', '/v1/projects')).json).toHaveLength(2);
    expect((await call('POST', '/v1/projects', { root: 'relative' })).status).toBe(400);
  });

  it('lists, reads and writes project files, and refuses paths outside the project', async () => {
    const root = join(dir, 'proj');
    const made = await call('POST', '/v1/projects', { root, name: 'p', create: true });
    const id = made.json.id;
    expect(
      (await call('PUT', `/v1/projects/${id}/file?path=src/a.txt`, { content: 'hi' })).status,
    ).toBe(200);
    expect((await call('GET', `/v1/projects/${id}/file?path=src/a.txt`)).json.content).toBe('hi');
    const top = (await call('GET', `/v1/projects/${id}/files?path=`)).json as Array<{
      name: string;
    }>;
    expect(top.map((e) => e.name)).toContain('src');
    expect((await call('GET', `/v1/projects/${id}/file?path=../x`)).status).toBe(400);
    expect((await call('GET', '/v1/projects/nope/files')).status).toBe(404);
  });

  it('opens a terminal, writes to it and reads the output', async () => {
    const root = join(dir, 'tproj');
    const { json: project } = await call('POST', '/v1/projects', { root, name: 't', create: true });
    const { json: term } = await call('POST', `/v1/projects/${project.id}/terminals`);
    await call('POST', `/v1/terminals/${term.id}/input`, { data: 'echo from-terminal\r' });
    let text = '';
    for (let i = 0; i < 100 && !text.includes('from-terminal'); i++) {
      await new Promise((r) => setTimeout(r, 100));
      text = (await call('GET', `/v1/terminals/${term.id}/output?after=0`)).json.data;
    }
    expect(text).toContain('from-terminal');
    expect((await call('DELETE', `/v1/terminals/${term.id}`)).status).toBe(200);
  }, 30_000);

  const waitJob = async (id: string) => {
    for (let i = 0; i < 300; i++) {
      const { json } = await call('GET', `/v1/jobs/${id}`);
      if (json.status !== 'running') return json;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error('job never finished');
  };
  const makeProject = async (name: string, scripts?: Record<string, string>) => {
    const root = join(dir, name);
    const { json: project } = await call('POST', '/v1/projects', { root, name, create: true });
    if (scripts) writeFileSync(join(root, 'package.json'), JSON.stringify({ name, scripts }));
    return { root, id: project.id as string };
  };

  it("runs a project's tests as a job and remembers the last result", async () => {
    const empty = await makeProject('no-tests');
    expect((await call('POST', `/v1/projects/${empty.id}/tests`)).status).toBe(400);

    const p = await makeProject('tests-proj', {
      test: "node -e \"console.log('# pass 2');console.log('# fail 0')\"",
    });
    const url = `/v1/projects/${p.id}/tests`;
    expect((await call('GET', url)).json).toBeNull();
    const started = await call('POST', url);
    expect(started.status).toBe(202);
    expect(started.json).toMatchObject({ kind: 'tests', projectId: p.id, status: 'running' });
    const finished = await waitJob(started.json.id);
    expect(finished).toMatchObject({ status: 'done', result: { ok: true, passed: 2, failed: 0 } });
    expect((await call('GET', url)).json).toMatchObject({ passed: 2 });

    const list = (await call('GET', '/v1/jobs')).json;
    expect(list[0]).toMatchObject({ id: started.json.id, status: 'done' });
    expect(list[0].result).toBeUndefined();
  });

  it('refuses a second test run while one is running and can cancel it', async () => {
    const marker = join(dir, 'slow-started').replace(/\\/g, '/');
    const p = await makeProject('slow-proj', {
      test: `node -e "require('fs').writeFileSync('${marker}','x');setTimeout(()=>{},30000)"`,
    });
    const url = `/v1/projects/${p.id}/tests`;
    const first = await call('POST', url);
    expect(first.status).toBe(202);
    expect((await call('POST', url)).status).toBe(409);
    for (let i = 0; i < 300 && !existsSync(marker); i++)
      await new Promise((r) => setTimeout(r, 20));
    expect((await call('POST', `/v1/jobs/${first.json.id}/cancel`)).status).toBe(200);
    expect((await call('GET', `/v1/jobs/${first.json.id}`)).json.status).toBe('cancelled');
    expect((await call('POST', `/v1/jobs/${first.json.id}/cancel`)).status).toBe(409);
    expect((await call('POST', '/v1/jobs/nope/cancel')).status).toBe(404);
    await new Promise((r) => setTimeout(r, 500));
  });

  it('summarises backend, projects, runs and jobs for the dashboard', async () => {
    const p = await makeProject('dash-proj', {
      test: "node -e \"console.log('# pass 1');console.log('# fail 0')\"",
    });
    const { json: run } = await call('POST', '/v1/runs', {
      projectRoot: p.root,
      brief: 'build a thing',
    });
    await waitFor(run.id, 'awaiting_plan_approval');
    const job = (await call('POST', `/v1/projects/${p.id}/tests`)).json;
    await waitJob(job.id);

    const { status, json } = await call('GET', '/v1/dashboard');
    expect(status).toBe(200);
    expect(json.backend).toMatchObject({ pid: process.pid });
    expect(json.backend.rssMb).toBeGreaterThan(0);
    expect(json.backend.uptimeSec).toBeGreaterThanOrEqual(0);
    expect(json.projects.map((x: { id: string }) => x.id)).toContain(p.id);
    const summary = json.runs.find((r: { id: string }) => r.id === run.id);
    expect(summary).toMatchObject({
      phase: 'awaiting_plan_approval',
      brief: 'build a thing',
      waiting: ['plan'],
    });
    expect(summary.tasks).toBeUndefined();
    expect(json.jobs[0]).toMatchObject({ id: job.id, status: 'done' });
    expect(json.jobs[0].result).toBeUndefined();
    expect((await call('GET', '/v1/dashboard', undefined, 'wrong')).status).toBe(401);
  });

  it('prepares and rolls back a release on request', async () => {
    const root = join(dir, 'rel-proj');
    const { json: project } = await call('POST', '/v1/projects', {
      root,
      name: 'rp',
      create: true,
    });
    const url = `/v1/projects/${project.id}/release`;
    expect((await call('POST', url, { bump: 'patch', notes: [] })).status).toBe(400);
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'x', version: '0.1.0' }));
    expect((await call('POST', url, { bump: 'huge', notes: [] })).status).toBe(400);
    const done = await call('POST', url, { bump: 'minor', notes: ['first'] });
    expect(done.json).toMatchObject({ from: '0.1.0', to: '0.2.0' });
    expect((await call('POST', `${url}/rollback`)).status).toBe(200);
    expect((await call('POST', `${url}/rollback`)).status).toBe(400);
  });

  it('sends an API request for the user and refuses non-http URLs', async () => {
    const target = createServer((_req, res) => res.end('pong')).listen(0, '127.0.0.1');
    await new Promise((r) => target.once('listening', r));
    const port = (target.address() as { port: number }).port;
    try {
      const ok = await call('POST', '/v1/http', {
        method: 'GET',
        url: `http://127.0.0.1:${port}/`,
      });
      expect(ok.json).toMatchObject({ status: 200, body: 'pong' });
      expect((await call('POST', '/v1/http', { method: 'GET', url: 'file:///x' })).status).toBe(
        400,
      );
      expect((await call('POST', '/v1/http', { method: 'TRACE', url: 'http://x' })).status).toBe(
        400,
      );
    } finally {
      target.close();
    }
  });

  it('says so when no update feed is configured', async () => {
    delete process.env['ASTRO_UPDATE_URL'];
    const r = await call('POST', '/v1/update-check', { current: '1.0.0' });
    expect(r.status).toBe(400);
    expect(r.json.error).toMatch(/no update feed/i);
  });

  it('browses a project database read-only and keeps to the project folder', async () => {
    const root = join(dir, 'db-proj');
    const { json: project } = await call('POST', '/v1/projects', {
      root,
      name: 'dbp',
      create: true,
    });
    const db = new DatabaseSync(join(root, 'app.db'));
    db.exec('create table t(a); insert into t values (1),(2);');
    db.close();
    const base = `/v1/projects/${project.id}/db`;
    expect((await call('GET', `${base}/tables?path=app.db`)).json).toEqual([
      { name: 't', rows: 2 },
    ]);
    const q = await call('POST', `${base}/query`, { path: 'app.db', sql: 'select a from t' });
    expect(q.json.rows).toEqual([[1], [2]]);
    expect(
      (await call('POST', `${base}/query`, { path: 'app.db', sql: 'delete from t' })).status,
    ).toBe(400);
    expect((await call('GET', `${base}/tables?path=../x.db`)).status).toBe(400);
  });

  it('reports an audit that cannot run as a failed job with the reason', async () => {
    const p = await makeProject('audit-proj', {});
    const r = await call('POST', `/v1/projects/${p.id}/audit`);
    expect(r.status).toBe(202);
    const job = await waitJob(r.json.id);
    expect(job.status).toBe('failed');
    expect(job.error).toMatch(/audit/i);
  });

  it('lists, adds and removes MCP servers for a project', async () => {
    const root = join(dir, 'mcp-proj');
    const { json: project } = await call('POST', '/v1/projects', {
      root,
      name: 'mp',
      create: true,
    });
    const url = `/v1/projects/${project.id}/mcp`;
    expect((await call('GET', url)).json).toEqual([]);
    const added = await call('POST', url, { name: 'files', command: 'npx', args: ['-y', 'x'] });
    expect(added.status).toBe(201);
    expect(added.json[0]).toMatchObject({ name: 'files', type: 'stdio' });
    expect((await call('POST', url, { name: 'files', command: 'y' })).status).toBe(400);
    expect((await call('POST', url, { name: 'h', url: 'http://insecure' })).status).toBe(400);
    expect((await call('DELETE', `${url}?name=files`)).json).toEqual([]);
    expect((await call('DELETE', `${url}?name=files`)).status).toBe(400);
  });

  it('pauses and stops a run', async () => {
    const { json: created } = await call('POST', '/v1/runs', { projectRoot: dir, brief: 'x' });
    await waitFor(created.id, 'awaiting_plan_approval');
    const stopped = await call('POST', `/v1/runs/${created.id}/stop`);
    expect(stopped.json, JSON.stringify(stopped)).toMatchObject({ phase: 'stopped' });
    expect((await call('POST', '/v1/runs/nope/stop')).status).toBe(404);
  });
});
