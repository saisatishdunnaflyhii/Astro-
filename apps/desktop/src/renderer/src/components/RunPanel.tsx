import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Circle,
  FileText,
  Loader2,
  PauseCircle,
  Shield,
  ShieldCheck,
} from 'lucide-react';
import { AgentAvatar } from '@/components/AgentAvatar';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { QuestionPanel } from './QuestionPanel';
import AgentGate from './agent-gate/AgentGate';
import PromptBar from './prompt-bar/PromptBar';
import { AGENTS, AGENT_NAMES, PHASES } from '@/lib/agents';
import { agentReport, duration, liveStatus, PHASE_AGENT } from '@/lib/conversation';
import { useNow, useRunEvents } from '@/lib/runEvents';
import {
  isFinished,
  type AgentId,
  type RunApproval,
  type RunEvent,
  type RunView,
} from '@/lib/types';
import { useWorkspace } from '@/lib/workspace';

type Act = (method: string, path: string, body?: unknown) => Promise<void>;
type Mode = 'review' | 'auto';
type AgentState = 'Running' | 'Waiting' | 'Done' | 'Idle';

const MODES: Array<{ id: Mode; name: string; text: string }> = [
  {
    id: 'review',
    name: 'Request Review',
    text: 'Ask before commands, installs, network and deploys.',
  },
  {
    id: 'auto',
    name: 'Auto',
    text: 'Run low-risk commands; still ask for installs, network, deletes and deploys.',
  },
];
const COMMANDS = [
  { key: 'feature', name: '/feature', description: 'Add a feature to this project' },
  { key: 'bugfix', name: '/bugfix', description: 'Find and fix a bug' },
  { key: 'tests', name: '/tests', description: 'Write tests for the code' },
];

function agentState(run: RunView | null, id: AgentId): AgentState {
  if (!run) return 'Idle';
  if (!isFinished(run) && (run.step?.agent ?? PHASE_AGENT[run.phase]) === id)
    return run.paused ? 'Waiting' : 'Running';
  return run.handoffs.some((h) => h.agent === id) ? 'Done' : 'Idle';
}

function AgentCard({
  agent,
  run,
  events,
  now,
}: {
  agent: (typeof AGENTS)[number];
  run: RunView | null;
  events: RunEvent[];
  now: number;
}) {
  const state = agentState(run, agent.id);
  const live = run && state === 'Running' ? liveStatus(run, events) : null;
  const report = run ? agentReport(run, events, agent.id) : null;
  const facts = report
    ? [
        report.completed.length > 0 &&
          `${report.completed.length} ${report.completed.length === 1 ? 'task' : 'tasks'}`,
        report.files.length > 0 &&
          `${report.files.length} ${report.files.length === 1 ? 'file' : 'files'}`,
        report.tests && `${report.tests.passed} tests passed`,
        report.seconds > 0 && duration(report.seconds),
      ].filter(Boolean)
    : [];
  const detail =
    state === 'Running'
      ? `${live?.text ?? 'Getting started'}${live?.since ? ` · ${duration(Math.max(0, Math.round((now - Date.parse(live.since)) / 1000)))}` : ''}`
      : state === 'Waiting'
        ? 'Paused'
        : state === 'Done'
          ? facts.length > 0
            ? facts.join(' · ')
            : 'Finished'
          : run
            ? 'Not started yet'
            : agent.role;
  return (
    <li
      data-testid={`agent-${agent.id}`}
      data-state={state}
      className="flex items-start gap-3 rounded-xl border bg-card px-3 py-2"
    >
      <AgentAvatar who={agent.id} />
      <div className="min-w-0 flex-1">
        <div className="font-medium">{agent.name}</div>
        <div
          className={`truncate text-xs ${state === 'Running' ? 'text-foreground' : 'text-muted-foreground'}`}
          title={detail}
        >
          {detail}
        </div>
      </div>
      <span className="mt-1" role="img" aria-label={state}>
        {state === 'Done' ? (
          <CheckCircle2 className="size-4 text-primary" />
        ) : state === 'Running' ? (
          <Loader2 className="size-4 animate-spin text-primary" />
        ) : state === 'Waiting' ? (
          <PauseCircle className="size-4 text-amber-400" />
        ) : (
          <Circle className="size-4 text-muted-foreground/50" />
        )}
      </span>
    </li>
  );
}

function ToolApproval({
  approval,
  answer,
}: {
  approval: RunApproval;
  answer: (ok: boolean) => void;
}) {
  const tool = approval.details?.tool;
  return (
    <div data-testid="approval" data-kind="tool" className="space-y-2">
      <AgentGate
        title={tool ? `Allow ${tool}?` : 'Agent needs permission'}
        description={approval.summary}
        showScope={false}
        reversible={false}
        width={320}
        surfaceColor="#262626"
        color="#e6e6e6"
        onDecision={(decision) => {
          if (decision === 'allow') answer(true);
          if (decision === 'deny') answer(false);
        }}
      />
      <pre className="max-h-28 overflow-auto rounded-md bg-card p-2 text-xs">
        {JSON.stringify(approval.details?.input ?? {}, null, 2)}
      </pre>
    </div>
  );
}

function GateApproval({
  approval,
  run,
  answer,
}: {
  approval: RunApproval;
  run: RunView;
  answer: (ok: boolean, feedback?: string) => void;
}) {
  const [feedback, setFeedback] = useState('');
  const plan = approval.kind === 'plan';
  return (
    <div
      data-testid="approval"
      data-kind={approval.kind}
      className="space-y-2 rounded-xl border bg-card p-3"
    >
      <div className="flex items-center gap-2 text-sm font-semibold">
        <FileText className="size-4 text-primary" />
        {plan ? 'Plan ready for approval' : 'Release ready for approval'}
      </div>
      <p className="text-muted-foreground">{approval.summary}</p>
      {plan && (
        <ul className="space-y-1">
          {run.tasks.map((t) => (
            <li key={t.id} data-testid="plan-task">
              <span className="text-muted-foreground">[{AGENT_NAMES[t.agent]}]</span> {t.title}
            </li>
          ))}
        </ul>
      )}
      <Textarea
        aria-label="Feedback"
        data-testid="feedback-input"
        rows={2}
        placeholder="What should change? (needed to request changes)"
        className="resize-none"
        value={feedback}
        onChange={(e) => setFeedback(e.target.value)}
      />
      <div className="flex gap-2">
        <Button size="sm" data-testid="approve" onClick={() => answer(true)}>
          Proceed
        </Button>
        <Button
          size="sm"
          variant="outline"
          data-testid="reject"
          disabled={!feedback.trim()}
          onClick={() => answer(false, feedback.trim())}
        >
          Request changes
        </Button>
      </div>
    </div>
  );
}

function ModeChip({ mode, setMode }: { mode: Mode; setMode: (mode: Mode) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className="mb-1 flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
          data-testid="permission-mode"
          title="Permissions"
        >
          {mode === 'auto' ? <ShieldCheck className="size-3.5" /> : <Shield className="size-3.5" />}
          {MODES.find((m) => m.id === mode)!.name}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        {MODES.map((m) => (
          <DropdownMenuItem
            key={m.id}
            data-testid={`mode-${m.id}`}
            onSelect={() => setMode(m.id)}
            className="items-start"
          >
            <div className="flex-1">
              <div className="text-xs font-medium">{m.name}</div>
              <div className="text-xs text-muted-foreground">{m.text}</div>
            </div>
            {m.id === mode && <Check className="mt-0.5 size-3.5" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface Props {
  run: RunView | null;
  active: RunView | null;
  error: string | null;
  act: Act;
}

export function RunPanel({ run, active, error, act }: Props) {
  const ws = useWorkspace();
  const [mode, setMode] = useState<Mode>('review');
  const start = (brief: string) => {
    if (!ws.project || !brief.trim()) return;
    void act('POST', '/v1/runs', {
      projectRoot: ws.project.root,
      brief: brief.trim(),
      permissionMode: mode,
    });
  };
  const answer = (id: string) => (approved: boolean, feedback?: string) =>
    void act('POST', `/v1/approvals/${id}`, { approved, feedback });
  const events = useRunEvents(run?.id);
  const now = useNow(active !== null);
  const live = active ? liveStatus(active, events) : null;
  const liveText = live
    ? `${AGENT_NAMES[live.agent]}: ${live.text}`
    : active?.phase.startsWith('awaiting')
      ? 'Waiting for your decision above'
      : 'A run is in progress';

  return (
    <>
      <h2 className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Agent activity
      </h2>
      <ul data-testid="agent-list" className="space-y-1.5 px-3 pb-3">
        {AGENTS.map((a) => (
          <AgentCard key={a.id} agent={a} run={run} events={events} now={now} />
        ))}
      </ul>
      <Separator />
      <div
        tabIndex={0}
        role="region"
        aria-label="Run log"
        className="min-h-0 flex-1 space-y-3 overflow-auto p-3"
        data-testid="run-log"
      >
        {!ws.project && <p className="text-muted-foreground">Open a project to start a run.</p>}
        {ws.project && !run && (
          <p data-testid="run-empty" className="py-6 text-center text-base text-foreground">
            What should we build today?
          </p>
        )}
        {run && (
          <p
            className="flex items-center gap-2 text-xs text-muted-foreground"
            data-testid="run-phase"
            data-phase={run.phase}
          >
            {run.phase === 'completed' ? <CheckCircle2 className="size-4 text-primary" /> : null}
            {PHASES[run.phase]}
            {run.fixCycles > 0 && ` · fix round ${run.fixCycles}`}
          </p>
        )}
        {live && (
          <div
            data-testid="now-doing"
            className="flex items-start gap-2 rounded-xl border bg-card px-3 py-2"
          >
            <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground">
                {AGENT_NAMES[live.agent]} is working
              </div>
              <div className="break-words">
                {live.text}
                {live.since &&
                  ` · ${duration(Math.max(0, Math.round((now - Date.parse(live.since)) / 1000)))}`}
              </div>
            </div>
          </div>
        )}
        {run?.failure && <p className="text-destructive">{run.failure}</p>}
        {run?.approvals.map((a) =>
          a.kind === 'tool' ? (
            <ToolApproval key={a.id} approval={a} answer={answer(a.id)} />
          ) : a.kind === 'question' ? (
            <QuestionPanel key={a.id} approval={a} answer={answer(a.id)} />
          ) : (
            <GateApproval key={a.id} approval={a} run={run} answer={answer(a.id)} />
          ),
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </div>
      <div className="p-3 pt-0" data-testid="composer">
        <ModeChip mode={mode} setMode={setMode} />
        <PromptBar
          placeholder={
            !ws.project
              ? 'Open a project first'
              : active
                ? liveText
                : 'Describe what you want built'
          }
          sources={[]}
          commands={COMMANDS}
          models={[{ key: 'claude-code', name: 'Claude Code', tag: 'Your login' }]}
          efforts={[]}
          busy={active !== null}
          inputDisabled={!ws.project || active !== null}
          onSend={(text: string) => start(text)}
          onStop={() => active && void act('POST', `/v1/runs/${active.id}/stop`)}
          background="#1b1b1b"
          menuBackground="#262626"
          color="#e6e6e6"
          sparkColor="#d97757"
          width={360}
          className="w-full"
        />
      </div>
    </>
  );
}
