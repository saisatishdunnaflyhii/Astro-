import { useState } from 'react';
import { Maximize2, Minimize2, Plus, Trash2, X } from 'lucide-react';
import { useLayout } from '@/lib/layout';
import { useWorkspace } from '@/lib/workspace';
import { ProblemsView, useProblems } from './ProblemsView';
import { TerminalView, killShell } from './TerminalView';
import { ActivityView } from './ActivityView';
import { ApiClientView } from './ApiClientView';
import { DatabaseView } from './DatabaseView';
import { McpView } from './McpView';
import { PreviewView } from './PreviewView';
import { ReleaseView } from './ReleaseView';
import { TestsView } from './TestsView';

type Tab =
  | 'terminal'
  | 'problems'
  | 'tests'
  | 'release'
  | 'api'
  | 'preview'
  | 'database'
  | 'mcp'
  | 'activity';

const TABS: ReadonlyArray<readonly [Tab, string]> = [
  ['terminal', 'Terminal'],
  ['problems', 'Problems'],
  ['tests', 'Tests'],
  ['release', 'Release'],
  ['api', 'API'],
  ['preview', 'Preview'],
  ['database', 'Database'],
  ['mcp', 'MCP'],
  ['activity', 'Activity'],
];

const iconButton =
  'flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-4';

export function BottomPanel() {
  const { project } = useWorkspace();
  const { setPanelOpen } = useLayout();
  const problems = useProblems();
  const [tab, setTab] = useState<Tab>('terminal');
  const [restart, setRestart] = useState(0);
  const [tall, setTall] = useState(false);

  const newShell = async () => {
    if (project) await killShell(project.id);
    setRestart((n) => n + 1);
  };

  return (
    <section
      aria-label="Panel"
      data-testid="bottom-panel"
      className={`${tall ? 'h-[60vh]' : 'h-56'} flex shrink-0 flex-col border-t`}
    >
      <div className="flex h-9 shrink-0 items-center border-b px-2">
        <div
          role="tablist"
          aria-label="Panels"
          className="flex h-full min-w-0 items-stretch gap-3 overflow-x-auto"
        >
          {TABS.map(([t, label]) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`flex h-full shrink-0 items-center border-b-2 px-1 text-xs ${tab === t ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
            >
              {t === 'problems' && problems.length ? `${label} (${problems.length})` : label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-1">
          {tab === 'terminal' && (
            <>
              <span data-testid="terminal-shell" className="px-1 text-xs text-muted-foreground">
                {navigator.userAgent.includes('Windows') ? 'powershell' : 'shell'}
              </span>
              <button
                className={iconButton}
                aria-label="New terminal"
                title="New terminal"
                data-testid="terminal-new"
                disabled={!project}
                onClick={() => void newShell()}
              >
                <Plus />
              </button>
              <button
                className={iconButton}
                aria-label="Kill terminal"
                title="Kill terminal"
                data-testid="terminal-kill"
                disabled={!project}
                onClick={() =>
                  project && void killShell(project.id).then(() => setRestart((n) => n + 1))
                }
              >
                <Trash2 />
              </button>
            </>
          )}
          <button
            className={iconButton}
            aria-label={tall ? 'Restore panel size' : 'Maximize panel'}
            title={tall ? 'Restore panel size' : 'Maximize panel'}
            data-testid="panel-maximize"
            onClick={() => setTall(!tall)}
          >
            {tall ? <Minimize2 /> : <Maximize2 />}
          </button>
          <button
            className={iconButton}
            aria-label="Close panel"
            title="Close panel"
            data-testid="panel-close"
            onClick={() => setPanelOpen(false)}
          >
            <X />
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1">
        {tab === 'terminal' &&
          (project ? (
            <TerminalView key={project.id} projectId={project.id} restart={restart} />
          ) : (
            <p className="p-3 text-muted-foreground">Open a project to use the terminal.</p>
          ))}
        {tab === 'tests' && <TestsView />}
        {tab === 'release' && <ReleaseView />}
        {tab === 'api' && <ApiClientView />}
        {tab === 'preview' && <PreviewView />}
        {tab === 'database' && <DatabaseView />}
        {tab === 'mcp' && <McpView />}
        {tab === 'activity' && <ActivityView />}
        {tab === 'problems' && <ProblemsView problems={problems} />}
      </div>
    </section>
  );
}
