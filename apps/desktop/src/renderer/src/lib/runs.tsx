import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { isFinished, type RunView } from './types';

/** The newest run for a project, refreshed twice a second, plus a helper to call run actions. */
export function useProjectRun(projectRoot: string | undefined) {
  const [run, setRun] = useState<RunView | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!projectRoot) return setRun(null);
    try {
      const runs = await api<RunView[]>('GET', '/v1/runs');
      const mine = runs.filter((r) => r.projectRoot === projectRoot);
      setRun(mine.at(-1) ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'could not load runs');
    }
  }, [projectRoot]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 500);
    return () => clearInterval(timer);
  }, [refresh]);

  const act = useCallback(
    async (method: string, path: string, body?: unknown) => {
      setError(null);
      try {
        await api(method, path, body);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'request failed');
      }
      await refresh();
    },
    [refresh],
  );

  return { run, error, act, active: run && !isFinished(run) ? run : null };
}
