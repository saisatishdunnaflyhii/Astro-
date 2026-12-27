import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PHASES } from '@/lib/agents';
import { api } from '@/lib/api';
import type { JobKind, JobStatus, JobSummary } from '@astro/shared';

interface RunSummary {
  id: string;
  projectRoot: string;
  brief: string;
  phase: string;
  paused: boolean;
  updatedAt: string;
  failure?: string;
  waiting: string[];
}

interface Dashboard {
  backend: { pid: number; rssMb: number; uptimeSec: number };
  projects: Array<{ id: string; name: string; root: string }>;
  runs: RunSummary[];
  jobs: JobSummary[];
}

const WAITING: Record<string, string> = {
  plan: 'Plan approval',
  release: 'Release approval',
  tool: 'Tool permission',
  question: 'Question from an agent',
};
const JOB_KINDS: Record<JobKind, string> = { tests: 'Tests', audit: 'Dependency audit' };
const JOB_STATUS: Record<JobStatus, string> = {
  running: 'Running',
  done: 'Finished',
  failed: 'Failed',
  cancelled: 'Cancelled',
};
const FINISHED = ['completed', 'failed', 'stopped'];

function duration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
}

const secondsSince = (iso: string, until = Date.now()) =>
  Math.max(0, Math.round((until - new Date(iso).getTime()) / 1000));

type Act = (method: string, path: string) => Promise<void>;
type Names = { byRoot(root: string): string; byId(id: string): string };

function Overview({ data, waiting }: { data: Dashboard; waiting: number }) {
  const working = data.runs.filter((r) => !FINISHED.includes(r.phase) && !r.paused).length;
  const running = data.jobs.filter((j) => j.status === 'running').length;
  const stats = [
    ['Projects', String(data.projects.length)],
    ['Runs working', String(working)],
    ['Waiting for you', String(waiting)],
    ['Jobs running', String(running)],
    ['Backend memory', `${data.backend.rssMb} MB`],
  ];
  return (
    <section aria-labelledby="dash-overview">
      <h2 id="dash-overview" className="mb-2 text-sm font-medium">
        Overview
      </h2>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-5">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-base tabular-nums" data-testid={`stat-${label}`}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">
        Backend process {data.backend.pid}, up {duration(data.backend.uptimeSec)}. Only one agent
        works at a time; other runs wait for it.
      </p>
    </section>
  );
}

function Waiting({ runs, names }: { runs: RunSummary[]; names: Names }) {
  return (
    <Section
      id="dash-needs"
      title="Waiting for you"
      empty={runs.length === 0 ? 'Nothing is waiting for an answer.' : undefined}
    >
      <ul className="text-xs" data-testid="dashboard-waiting">
        {runs.map((r) => (
          <li key={r.id} className="py-0.5">
            {names.byRoot(r.projectRoot)}: {r.waiting.map((w) => WAITING[w] ?? w).join(', ')}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Section({
  id,
  title,
  empty,
  children,
}: {
  id: string;
  title: string;
  empty?: string;
  children?: ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-2 text-sm font-medium">
        {title}
      </h2>
      {empty ? <p className="text-xs text-muted-foreground">{empty}</p> : children}
    </section>
  );
}

/** The one scrolling box of a wide table. It takes focus, so the keyboard can scroll it. */
function Scroller({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className="overflow-x-auto [&_[data-slot=table-container]]:overflow-visible"
    >
      {children}
    </div>
  );
}

function DataTable({
  label,
  testId,
  columns,
  children,
}: {
  label: string;
  testId: string;
  columns: string[];
  children: ReactNode;
}) {
  return (
    <Scroller label={label}>
      <Table data-testid={testId}>
        <TableHeader>
          <TableRow>
            {columns.map((c) => (
              <TableHead key={c} scope="col">
                {c}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>{children}</TableBody>
      </Table>
    </Scroller>
  );
}

function ActionButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: string;
}) {
  return (
    <Button
      size="sm"
      variant="outline"
      className="h-6 text-xs"
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function RunActions({ run, name, act }: { run: RunSummary; name: string; act: Act }) {
  if (FINISHED.includes(run.phase)) return null;
  const toggle = run.paused ? 'resume' : 'pause';
  return (
    <span className="flex flex-wrap gap-1">
      <ActionButton
        label={`${run.paused ? 'Resume' : 'Pause'} the run in ${name}`}
        onClick={() => void act('POST', `/v1/runs/${run.id}/${toggle}`)}
      >
        {run.paused ? 'Resume' : 'Pause'}
      </ActionButton>
      <ActionButton
        label={`Stop the run in ${name}`}
        onClick={() => void act('POST', `/v1/runs/${run.id}/stop`)}
      >
        Stop
      </ActionButton>
    </span>
  );
}

function RunsTable({ runs, names, act }: { runs: RunSummary[]; names: Names; act: Act }) {
  return (
    <Section
      id="dash-runs"
      title="Agent runs"
      empty={runs.length === 0 ? 'No runs yet.' : undefined}
    >
      <DataTable
        label="Agent runs table"
        testId="dashboard-runs"
        columns={['Project', 'Brief', 'State', 'Updated', 'Actions']}
      >
        {runs.map((r) => {
          const name = names.byRoot(r.projectRoot);
          return (
            <TableRow key={r.id}>
              <TableCell className="whitespace-normal">{name}</TableCell>
              <TableCell className="max-w-40 truncate" title={r.brief}>
                {r.brief}
              </TableCell>
              <TableCell
                className={`whitespace-normal ${r.phase === 'failed' ? 'text-destructive' : ''}`}
                title={r.failure}
              >
                {PHASES[r.phase] ?? r.phase}
                {r.paused && !FINISHED.includes(r.phase) ? ' (paused)' : ''}
              </TableCell>
              <TableCell className="whitespace-normal tabular-nums">
                {duration(secondsSince(r.updatedAt))} ago
              </TableCell>
              <TableCell>
                <RunActions run={r} name={name} act={act} />
              </TableCell>
            </TableRow>
          );
        })}
      </DataTable>
    </Section>
  );
}

function JobsTable({ jobs, names, act }: { jobs: JobSummary[]; names: Names; act: Act }) {
  return (
    <Section
      id="dash-jobs"
      title="Background jobs"
      empty={
        jobs.length === 0 ? 'No jobs yet. Test runs and dependency audits appear here.' : undefined
      }
    >
      <DataTable
        label="Background jobs table"
        testId="dashboard-jobs"
        columns={['Job', 'Project', 'Status', 'Time', 'Detail', 'Actions']}
      >
        {jobs.slice(0, 20).map((j) => {
          const project = names.byId(j.projectId);
          const end = j.finishedAt ? Date.parse(j.finishedAt) : undefined;
          return (
            <TableRow key={j.id} data-job-status={j.status}>
              <TableCell>{JOB_KINDS[j.kind]}</TableCell>
              <TableCell className="whitespace-normal">{project}</TableCell>
              <TableCell className={j.status === 'failed' ? 'text-destructive' : undefined}>
                {JOB_STATUS[j.status]}
              </TableCell>
              <TableCell className="tabular-nums">
                {duration(secondsSince(j.startedAt, end))}
              </TableCell>
              <TableCell className="max-w-40 truncate" title={j.error}>
                {j.error ?? '–'}
              </TableCell>
              <TableCell>
                {j.status === 'running' && (
                  <ActionButton
                    label={`Cancel ${JOB_KINDS[j.kind].toLowerCase()} in ${project}`}
                    onClick={() => void act('POST', `/v1/jobs/${j.id}/cancel`)}
                  >
                    Cancel
                  </ActionButton>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </DataTable>
    </Section>
  );
}

export function DashboardView() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setData(await api<Dashboard>('GET', '/v1/dashboard'));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'could not load the dashboard');
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 1000);
    return () => clearInterval(timer);
  }, [refresh]);

  const act: Act = async (method, path) => {
    try {
      await api(method, path);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'the action failed');
    }
    await refresh();
  };

  if (!data)
    return (
      <p className="p-4 text-muted-foreground" data-testid="dashboard">
        {error ?? 'Loading…'}
      </p>
    );

  const names: Names = {
    byRoot: (root) =>
      data.projects.find((p) => p.root === root)?.name ?? root.split(/[\\/]/).at(-1) ?? root,
    byId: (id) => data.projects.find((p) => p.id === id)?.name ?? id,
  };
  const runs = [...data.runs].reverse();
  const waiting = runs.filter((r) => r.waiting.length > 0);

  return (
    <div className="flex flex-col gap-6 p-4" data-testid="dashboard">
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <Overview data={data} waiting={waiting.length} />
      <Waiting runs={waiting} names={names} />
      <RunsTable runs={runs} names={names} act={act} />
      <JobsTable jobs={data.jobs} names={names} act={act} />
    </div>
  );
}
