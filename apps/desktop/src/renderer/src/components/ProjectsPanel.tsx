import { FolderOpen, FolderPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useWorkspace } from '@/lib/workspace';

export function ProjectsPanel() {
  const ws = useWorkspace();
  return (
    <div className="flex h-full flex-col">
      <h2 className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Projects
      </h2>
      <div className="flex gap-2 px-3 pb-2">
        <Button
          size="sm"
          variant="outline"
          className="h-7 flex-1 gap-1 text-xs"
          onClick={() => void ws.newProject()}
        >
          <FolderPlus className="size-3.5" /> New project
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-7 flex-1 gap-1 text-xs"
          onClick={() => void ws.openFolder()}
        >
          <FolderOpen className="size-3.5" /> Open folder
        </Button>
      </div>
      {ws.error && (
        <p role="alert" className="px-3 pb-2 text-xs text-destructive">
          {ws.error}
        </p>
      )}
      {ws.projects.length === 0 ? (
        <p className="px-3 text-xs text-muted-foreground">
          No projects yet. Create one in an empty folder, or open an existing folder.
        </p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-auto px-1" data-testid="project-list">
          {ws.projects.map((p) => (
            <li key={p.id}>
              <button
                onClick={() => ws.select(p.id)}
                aria-current={ws.project?.id === p.id}
                title={p.root}
                className="flex h-8 w-full items-center rounded-md px-2 text-left hover:bg-accent aria-[current=true]:bg-accent"
              >
                <span className="truncate">{p.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
