import { Pause, Play, Square } from 'lucide-react';
import { AboutDialog, SettingsMenu, UpdateDialog } from '@/components/AppMenus';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useEditor } from '@/lib/editor';
import { useLayout } from '@/lib/layout';
import { monaco } from '@/lib/monaco';
import { useWorkspace } from '@/lib/workspace';
import type { RunView } from '@/lib/types';

interface Props {
  run: RunView | null;
  act: (method: string, path: string, body?: unknown) => Promise<void>;
}

const triggerClass =
  'flex h-7 items-center rounded px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground';

function Menu({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={triggerClass} data-testid={`menu-${label.toLowerCase()}`}>
        {label}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-48">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TopBar({ run, act }: Props) {
  const ws = useWorkspace();
  const editor = useEditor();
  const layout = useLayout();
  const post = (action: string) => () => run && void act('POST', `/v1/runs/${run.id}/${action}`);
  const canEdit = layout.center === 'editor' && editor.active !== null;
  const command = (id: string) => () => void monaco.editor.getEditors()[0]?.getAction(id)?.run();
  const showSide = (side: 'explorer' | 'projects') => () => layout.setSide(side);

  return (
    <header className="flex h-10 shrink-0 items-center gap-1 border-b px-3" data-testid="top-bar">
      <span className="mr-2 font-semibold tracking-tight">Astro</span>
      <nav aria-label="Menu" className="flex items-center">
        <Menu label="File">
          <DropdownMenuItem data-testid="file-new" onSelect={() => void ws.newProject()}>
            New project…
          </DropdownMenuItem>
          <DropdownMenuItem data-testid="file-open" onSelect={() => void ws.openFolder()}>
            Open folder…
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!editor.active} onSelect={() => void editor.save()}>
            Save <DropdownMenuShortcut>Ctrl+S</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!editor.active}
            onSelect={() => editor.active && editor.close(editor.active)}
          >
            Close tab
          </DropdownMenuItem>
        </Menu>
        <Menu label="Edit">
          <DropdownMenuItem disabled={!canEdit} onSelect={command('undo')}>
            Undo <DropdownMenuShortcut>Ctrl+Z</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!canEdit} onSelect={command('redo')}>
            Redo <DropdownMenuShortcut>Ctrl+Y</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!canEdit} onSelect={command('actions.find')}>
            Find <DropdownMenuShortcut>Ctrl+F</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!canEdit}
            onSelect={command('editor.action.startFindReplace')}
          >
            Replace <DropdownMenuShortcut>Ctrl+H</DropdownMenuShortcut>
          </DropdownMenuItem>
        </Menu>
        <Menu label="View">
          <DropdownMenuItem data-testid="view-explorer" onSelect={showSide('explorer')}>
            Explorer
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={showSide('projects')}>Projects</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => layout.setCenter('editor')}>Editor</DropdownMenuItem>
          <DropdownMenuItem data-testid="view-run" onSelect={() => layout.setCenter('run')}>
            Run details
          </DropdownMenuItem>
          <DropdownMenuItem
            data-testid="view-dashboard"
            onSelect={() => layout.setCenter('dashboard')}
          >
            Dashboard
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            data-testid="view-panel"
            onSelect={() => layout.setPanelOpen(!layout.panelOpen)}
          >
            {layout.panelOpen ? 'Hide' : 'Show'} terminal panel
          </DropdownMenuItem>
          <DropdownMenuItem
            data-testid="view-chat"
            onSelect={() => layout.setChatOpen(!layout.chatOpen)}
          >
            {layout.chatOpen ? 'Hide' : 'Show'} chat
          </DropdownMenuItem>
        </Menu>
        <Menu label="Project">
          <DropdownMenuLabel>Switch project</DropdownMenuLabel>
          {ws.projects.length === 0 && (
            <DropdownMenuItem disabled>No projects yet</DropdownMenuItem>
          )}
          {ws.projects.map((p) => (
            <DropdownMenuItem key={p.id} onSelect={() => ws.select(p.id)}>
              {p.name}
              {ws.project?.id === p.id && <DropdownMenuShortcut>current</DropdownMenuShortcut>}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={showSide('projects')}>Show all projects</DropdownMenuItem>
        </Menu>
        <Menu label="Agents">
          <DropdownMenuItem onSelect={() => layout.setChatOpen(true)}>
            Show agent panel
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!run || run.paused} onSelect={post('pause')}>
            Pause run
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!run?.paused} onSelect={post('resume')}>
            Resume run
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!run} onSelect={post('stop')}>
            Stop run
          </DropdownMenuItem>
        </Menu>
        <Menu label="Help">
          <DropdownMenuItem data-testid="help-about" onSelect={() => layout.setAboutOpen(true)}>
            About Astro
          </DropdownMenuItem>
          <DropdownMenuItem data-testid="help-update" onSelect={() => layout.setUpdateOpen(true)}>
            Check for updates…
          </DropdownMenuItem>
        </Menu>
      </nav>
      <span className="ml-3 truncate text-muted-foreground" data-testid="top-project">
        {ws.project?.name ?? 'No project open'}
      </span>
      <div className="ml-auto flex items-center gap-1">
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1 px-2 text-xs"
          data-testid="top-resume"
          disabled={!run?.paused}
          onClick={post('resume')}
        >
          <Play className="size-3.5" /> Resume
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1 px-2 text-xs"
          data-testid="top-pause"
          disabled={!run || run.paused}
          onClick={post('pause')}
        >
          <Pause className="size-3.5" /> Pause
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1 px-2 text-xs"
          data-testid="top-stop"
          disabled={!run}
          onClick={post('stop')}
        >
          <Square className="size-3.5" /> Stop
        </Button>
        <SettingsMenu />
      </div>
      <AboutDialog />
      <UpdateDialog />
    </header>
  );
}
