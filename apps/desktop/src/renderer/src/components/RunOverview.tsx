import { CheckCircle2, Circle, Loader2, XCircle } from 'lucide-react';
import { AgentAvatar } from '@/components/AgentAvatar';
import { AGENTS, AGENT_NAMES, PHASES } from '@/lib/agents';
import { agentReport, duration, liveStatus, PHASE_AGENT } from '@/lib/conversation';
import { useEditor } from '@/lib/editor';
import { useNow, useRunEvents } from '@/lib/runEvents';
import { isFinished, type RunTask, type RunView } from '@/lib/types';
import { useWorkspace } from '@/lib/workspace';

function Heading({ id, children }: { id: string; children: string }) {
  return (
    <h2
      id={id}
      className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground"
    >
      {children}
    </h2>
  );
}

function TaskIcon({ status }: { status: RunTask['status'] }) {
  if (status === 'done') return <CheckCircle2 className="size-4 text-primary" aria-label="Done" />;
  if (status === 'running')
    return <Loader2 className="size-4 animate-spin text-primary" aria-label="In progress" />;
  if (status === 'failed')
    return <XCircle className="size-4 text-destructive" aria-label="Failed" />;
  return <Circle className="size-4 text-muted-foreground/60" aria-label="Not started" />;
}

/** First sentence of a summary, cut to a readable length. */
const headline = (text: string): string => {
  const first = text.trim().split(/(?<=[.!?])\s/)[0] ?? text;
  return first.length > 160 ? `${first.slice(0, 157)}…` : first;
};

function Report({
  run,
  report,
}: {
  run: RunView;
  report: NonNullable<ReturnType<typeof agentReport>>;
}) {
  const editor = useEditor();
  const meta = AGENTS.find((a) => a.id === report.agent)!;
  const busy = !isFinished(run) && (run.step?.agent ?? PHASE_AGENT[run.phase]) === report.agent;
  const stats = [
    report.completed.length > 0 &&
      `${report.completed.length} ${report.completed.length === 1 ? 'task' : 'tasks'} done`,
    report.files.length > 0 &&
      `${report.files.length} ${report.files.length === 1 ? 'file' : 'files'} changed`,
    report.tests &&
      (report.tests.failed === 0
        ? `${report.tests.passed} tests passed`
        : `${report.tests.passed} passed, ${report.tests.failed} failed`),
    report.seconds > 0 && duration(report.seconds),
  ].filter(Boolean);
  const hasDetails =
    report.summaries.length > 1 || report.files.length > 0 || report.decisions.length > 0;
  return (
    <article
      data-testid="agent-report"
      data-agent={report.agent}
      className="rounded-xl border bg-card/40 p-3"
    >
      <div className="flex items-center gap-3">
        <AgentAvatar who={report.agent} />
        <div className="min-w-0 flex-1">
          <div className="font-medium">{meta.name}</div>
          <div className="text-xs text-muted-foreground">{stats.join(' · ')}</div>
        </div>
        {busy ? (
          <Loader2 className="size-4 animate-spin text-primary" aria-label="Still working" />
        ) : (
          <CheckCircle2 className="size-4 text-primary" aria-label="Finished" />
        )}
      </div>
      <p className="mt-2 pl-11">{headline(report.summaries.at(-1) ?? '')}</p>
      {report.issues.length > 0 && (
        <p className="mt-1 pl-11 text-amber-400">
          Needs attention: {headline(report.issues[0]!)}
          {report.issues.length > 1 && ` (+${report.issues.length - 1} more)`}
        </p>
      )}
      {hasDetails && (
        <details className="mt-2 pl-11">
          <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
            Show details
          </summary>
          <div className="mt-2 space-y-3">
            {report.summaries.length > 1 && (
              <ul className="space-y-1">
                {report.summaries.map((t, i) => (
                  <li key={i} className="flex gap-2">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                    {headline(t)}
                  </li>
                ))}
              </ul>
            )}
            {report.files.length > 0 && (
              <div data-testid="report-files" className="flex flex-wrap gap-1.5">
                {report.files.map((f) => (
                  <button
                    key={f}
                    onClick={() => void editor.open(f)}
                    className="rounded-md bg-muted px-2 py-0.5 text-xs hover:bg-accent"
                  >
                    {f}
                  </button>
                ))}
              </div>
            )}
            {report.decisions.length > 0 && (
              <div>
                <div className="mb-1 text-xs text-muted-foreground">Key choices</div>
                <ul className="list-disc space-y-0.5 pl-4">
                  {report.decisions.slice(0, 5).map((d) => (
                    <li key={d}>{headline(d)}</li>
                  ))}
                </ul>
              </div>
            )}
            {report.issues.length > 1 && (
              <ul className="list-disc space-y-0.5 pl-4 text-amber-400">
                {report.issues.slice(1).map((d) => (
                  <li key={d}>{headline(d)}</li>
                ))}
              </ul>
            )}
          </div>
        </details>
      )}
    </article>
  );
}

export function RunOverview({ run }: { run: RunView | null }) {
  const ws = useWorkspace();
  const events = useRunEvents(run?.id);
  const live = run ? liveStatus(run, events) : null;
  const now = useNow(live !== null);
  if (!ws.project) {
    return (
      <div
        className="flex h-full items-center justify-center p-8 text-center text-muted-foreground"
        data-testid="overview-empty"
      >
        <div>
          <h1 className="text-base font-medium text-foreground">Open a project to begin</h1>
          <p className="mt-1">
            Create one in an empty folder, or open an existing folder from the Projects panel.
          </p>
        </div>
      </div>
    );
  }
  if (!run) {
    return (
      <div className="p-6" data-testid="overview-idle">
        <h1 className="text-base font-medium">{ws.project.name}</h1>
        <p className="mt-1 text-muted-foreground">{ws.project.root}</p>
        <p className="mt-4 text-muted-foreground">
          No runs yet. Describe what you want built in the agent panel on the right.
        </p>
      </div>
    );
  }
  const reports = AGENTS.map((a) => agentReport(run, events, a.id)).filter((r) => r !== null);
  const doneCount = run.tasks.filter((t) => t.status === 'done').length;
  return (
    <div className="space-y-6 p-6" data-testid="run-overview">
      <header>
        <h1 className="text-base font-medium">{run.brief}</h1>
        <p className="mt-1 flex items-center gap-2 text-muted-foreground">
          {live && <Loader2 className="size-3.5 animate-spin text-primary" />}
          {live
            ? `${AGENT_NAMES[live.agent]} · ${live.text}${live.since ? ` · ${duration(Math.max(0, Math.round((now - Date.parse(live.since)) / 1000)))}` : ''}`
            : PHASES[run.phase]}
        </p>
        {run.failure && (
          <p role="alert" className="mt-2 text-destructive">
            {run.failure}
          </p>
        )}
      </header>
      <section aria-labelledby="tasks-h">
        <Heading id="tasks-h">
          {run.tasks.length > 0
            ? `Progress · ${doneCount} of ${run.tasks.length} done`
            : 'Progress'}
        </Heading>
        {run.tasks.length === 0 ? (
          <p className="text-muted-foreground">The Planner is working out the steps.</p>
        ) : (
          <ul className="divide-y rounded-xl border">
            {run.tasks.map((t) => (
              <li
                key={t.id}
                data-testid="task-row"
                data-status={t.status}
                className="flex items-center gap-3 px-3 py-2"
              >
                <TaskIcon status={t.status} />
                <span className="min-w-0 flex-1 truncate" title={t.title}>
                  {t.title}
                </span>
                <span className="text-xs text-muted-foreground">{AGENT_NAMES[t.agent]}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {reports.length > 0 && (
        <section aria-labelledby="reports-h">
          <Heading id="reports-h">Work reports</Heading>
          <div className="space-y-2">
            {reports.map((r) => (
              <Report key={r.agent} run={run} report={r} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
