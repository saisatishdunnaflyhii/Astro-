import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api } from './api';
import { useWorkspace } from './workspace';

export interface Tab {
  path: string;
  content: string;
  saved: string;
}

interface EditorState {
  tabs: Tab[];
  active: string | null;
  error: string | null;
  open(path: string): Promise<void>;
  activate(path: string): void;
  edit(path: string, content: string): void;
  save(path?: string): Promise<void>;
  close(path: string): void;
  isDirty(path: string): boolean;
}

const Context = createContext<EditorState | null>(null);

export function useEditor(): EditorState {
  const value = useContext(Context);
  if (!value) throw new Error('useEditor needs an EditorProvider');
  return value;
}

const query = (path: string) => `path=${encodeURIComponent(path)}`;

export function EditorProvider({ children }: { children: ReactNode }) {
  const { project } = useWorkspace();
  const projectId = project?.id;
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTabs([]);
    setActive(null);
    setError(null);
  }, [projectId]);

  const open = useCallback(
    async (path: string) => {
      if (!projectId) return;
      setError(null);
      if (tabs.some((t) => t.path === path)) return setActive(path);
      try {
        const { content } = await api<{ content: string }>(
          'GET',
          `/v1/projects/${projectId}/file?${query(path)}`,
        );
        setTabs((all) =>
          all.some((t) => t.path === path) ? all : [...all, { path, content, saved: content }],
        );
        setActive(path);
      } catch (e) {
        setError(`${path}: ${e instanceof Error ? e.message : 'could not open the file'}`);
      }
    },
    [projectId, tabs],
  );

  const save = useCallback(
    async (path = active ?? undefined) => {
      const tab = tabs.find((t) => t.path === path);
      if (!tab || !projectId) return;
      try {
        await api('PUT', `/v1/projects/${projectId}/file?${query(tab.path)}`, {
          content: tab.content,
        });
        setTabs((all) => all.map((t) => (t.path === tab.path ? { ...t, saved: tab.content } : t)));
        setError(null);
      } catch (e) {
        setError(`${tab.path}: ${e instanceof Error ? e.message : 'could not save'}`);
      }
    },
    [active, projectId, tabs],
  );

  const close = useCallback((path: string) => {
    setTabs((all) => {
      const next = all.filter((t) => t.path !== path);
      setActive((current) => (current === path ? (next.at(-1)?.path ?? null) : current));
      return next;
    });
  }, []);

  const value = useMemo<EditorState>(
    () => ({
      tabs,
      active,
      error,
      open,
      activate: setActive,
      edit: (path, content) =>
        setTabs((all) => all.map((t) => (t.path === path ? { ...t, content } : t))),
      save,
      close,
      isDirty: (path) => {
        const t = tabs.find((x) => x.path === path);
        return !!t && t.content !== t.saved;
      },
    }),
    [tabs, active, error, open, save, close],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
