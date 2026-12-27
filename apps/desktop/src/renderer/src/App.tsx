import { Files, Folders } from 'lucide-react';
import { BottomPanel } from '@/components/BottomPanel';
import { DashboardView } from '@/components/DashboardView';
import { EditorArea } from '@/components/EditorArea';
import { Explorer } from '@/components/Explorer';
import { ProjectsPanel } from '@/components/ProjectsPanel';
import { RunOverview } from '@/components/RunOverview';
import { RunPanel } from '@/components/RunPanel';
import { StatusBar } from '@/components/StatusBar';
import { TopBar } from '@/components/TopBar';
import { useLayout, type SideView } from '@/lib/layout';
import { useProjectRun } from '@/lib/runs';
import { useWorkspace } from '@/lib/workspace';

const VIEWS = [
  { id: 'explorer', label: 'Explorer', Icon: Files },
  { id: 'projects', label: 'Projects', Icon: Folders },
] as const;

export function App() {
  const ws = useWorkspace();
  const { run, error, act, active } = useProjectRun(ws.project?.root);
  const { side: view, setSide: setView, center, setCenter, panelOpen, chatOpen } = useLayout();
  return (
    <div className="flex h-full flex-col">
      <TopBar run={active} act={act} />
      <div className="flex min-h-0 flex-1">
        <nav
          aria-label="Activity bar"
          className="flex w-12 shrink-0 flex-col items-center gap-1 border-r py-2"
        >
          {VIEWS.map(({ id, label, Icon }) => (
            <button
              key={id}
              aria-label={label}
              aria-pressed={view === id}
              title={label}
              onClick={() => setView(id as SideView)}
              className={`flex size-9 items-center justify-center rounded-md hover:bg-accent ${view === id ? 'bg-accent text-foreground' : 'text-muted-foreground'}`}
            >
              <Icon className="size-5" />
            </button>
          ))}
        </nav>
        <aside
          aria-label={view === 'explorer' ? 'Explorer' : 'Projects'}
          data-testid="left-panel"
          className="w-64 shrink-0 border-r"
        >
          {view === 'explorer' ? <Explorer /> : <ProjectsPanel />}
        </aside>
        <main className="flex min-w-0 flex-1 flex-col">
          <div
            role="tablist"
            aria-label="Workspace"
            className="flex h-9 shrink-0 items-stretch gap-4 border-b px-3"
          >
            {(['editor', 'run', 'dashboard'] as const).map((id) => (
              <button
                key={id}
                role="tab"
                aria-selected={center === id}
                data-testid={`center-${id}`}
                onClick={() => setCenter(id)}
                className={`flex items-center border-b-2 px-1 text-xs uppercase tracking-wide ${center === id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
              >
                {id === 'editor' ? 'Editor' : id === 'run' ? 'Run' : 'Dashboard'}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1">
            {center === 'editor' ? (
              <EditorArea />
            ) : center === 'dashboard' ? (
              <div
                tabIndex={0}
                role="region"
                aria-label="Dashboard"
                className="h-full overflow-auto"
              >
                <DashboardView />
              </div>
            ) : (
              <div
                tabIndex={0}
                role="region"
                aria-label="Run details"
                className="h-full overflow-auto"
              >
                <RunOverview run={run} />
              </div>
            )}
          </div>
          {panelOpen && <BottomPanel />}
        </main>
        {chatOpen && (
          <aside
            aria-label="AI chat and agent activity"
            data-testid="right-panel"
            className="flex w-96 shrink-0 flex-col border-l"
          >
            <RunPanel run={run} active={active} error={error} act={act} />
          </aside>
        )}
      </div>
      <StatusBar />
    </div>
  );
}
