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

export interface Project {
  id: string;
  name: string;
  root: string;
  imported: boolean;
}

interface Workspace {
  projects: Project[];
  project: Project | null;
  error: string | null;
  select(id: string): void;
  openFolder(): Promise<void>;
  newProject(): Promise<void>;
}

const Context = createContext<Workspace | null>(null);
const SELECTED_KEY = 'astro.project';
const baseName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? 'project';

export function useWorkspace(): Workspace {
  const value = useContext(Context);
  if (!value) throw new Error('useWorkspace needs a WorkspaceProvider');
  return value;
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selected, setSelected] = useState<string | null>(() => localStorage.getItem(SELECTED_KEY));
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setProjects(await api<Project[]>('GET', '/v1/projects'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'could not load projects');
    }
  }, []);
  useEffect(() => void load(), [load]);

  const select = useCallback((id: string) => {
    localStorage.setItem(SELECTED_KEY, id);
    setSelected(id);
  }, []);

  const add = useCallback(
    async (body: object) => {
      setError(null);
      try {
        const project = await api<Project>('POST', '/v1/projects', body);
        await load();
        select(project.id);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'could not add the project');
      }
    },
    [load, select],
  );

  const value = useMemo<Workspace>(
    () => ({
      projects,
      project: projects.find((p) => p.id === selected) ?? null,
      error,
      select,
      openFolder: async () => {
        const root = await window.astro.pickFolder();
        if (root) await add({ root });
      },
      newProject: async () => {
        const root = await window.astro.pickFolder();
        if (root) await add({ root, name: baseName(root), create: true });
      },
    }),
    [projects, selected, error, select, add],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
