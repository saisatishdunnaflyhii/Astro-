import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, File, Folder, RefreshCw } from 'lucide-react';
import { api } from '@/lib/api';
import { useEditor } from '@/lib/editor';
import { useWorkspace } from '@/lib/workspace';

interface Entry {
  name: string;
  type: 'dir' | 'file';
}

function Node({
  projectId,
  path,
  entry,
  depth,
}: {
  projectId: string;
  path: string;
  entry: Entry;
  depth: number;
}) {
  const editor = useEditor();
  const [open, setOpen] = useState(false);
  const [children, setChildren] = useState<Entry[] | null>(null);
  const full = path ? `${path}/${entry.name}` : entry.name;

  const load = useCallback(async () => {
    setChildren(
      await api<Entry[]>('GET', `/v1/projects/${projectId}/files?path=${encodeURIComponent(full)}`),
    );
  }, [projectId, full]);

  const pad = { paddingLeft: 8 + depth * 12 };
  if (entry.type === 'file') {
    return (
      <li>
        <button
          style={pad}
          data-testid="tree-file"
          aria-current={editor.active === full}
          onClick={() => void editor.open(full)}
          className="flex h-6 w-full items-center gap-1.5 pr-2 text-left hover:bg-accent aria-[current=true]:bg-accent"
        >
          <File className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{entry.name}</span>
        </button>
      </li>
    );
  }
  return (
    <li>
      <button
        style={pad}
        data-testid="tree-folder"
        aria-expanded={open}
        onClick={() => {
          if (!open && !children) void load();
          setOpen(!open);
        }}
        className="flex h-6 w-full items-center gap-1 pr-2 text-left hover:bg-accent"
      >
        {open ? (
          <ChevronDown className="size-3.5 shrink-0" />
        ) : (
          <ChevronRight className="size-3.5 shrink-0" />
        )}
        <Folder className="size-3.5 shrink-0 text-primary" />
        <span className="truncate">{entry.name}</span>
      </button>
      {open && children && (
        <ul>
          {children.map((c) => (
            <Node key={c.name} projectId={projectId} path={full} entry={c} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function Explorer() {
  const { project } = useWorkspace();
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!project) return setEntries(null);
    let cancelled = false;
    api<Entry[]>('GET', `/v1/projects/${project.id}/files?path=`)
      .then((list) => !cancelled && (setEntries(list), setError(null)))
      .catch(
        (e) => !cancelled && setError(e instanceof Error ? e.message : 'could not list files'),
      );
    return () => {
      cancelled = true;
    };
  }, [project, version]);

  return (
    <div className="flex h-full flex-col" data-testid="explorer">
      <div className="flex items-center justify-between px-3 py-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Explorer
        </h2>
        <button
          aria-label="Refresh explorer"
          title="Refresh explorer"
          onClick={() => setVersion((v) => v + 1)}
          className="flex size-6 items-center justify-center rounded hover:bg-accent"
        >
          <RefreshCw className="size-3.5" />
        </button>
      </div>
      {!project && (
        <p className="px-3 text-xs text-muted-foreground">Open a project to see its files.</p>
      )}
      {error && (
        <p role="alert" className="px-3 text-xs text-destructive">
          {error}
        </p>
      )}
      {project && entries?.length === 0 && (
        <p className="px-3 text-xs text-muted-foreground">This folder is empty.</p>
      )}
      {project && entries && (
        <ul className="min-h-0 flex-1 overflow-auto pb-2" key={`${project.id}-${version}`}>
          {entries.map((e) => (
            <Node key={e.name} projectId={project.id} path="" entry={e} depth={0} />
          ))}
        </ul>
      )}
    </div>
  );
}
