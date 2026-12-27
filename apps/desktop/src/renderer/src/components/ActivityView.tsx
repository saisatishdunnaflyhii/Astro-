import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '@/lib/api';
import type { RunView } from '@/lib/types';
import { useWorkspace } from '@/lib/workspace';

interface RunEvent {
  seq: number;
  type: string;
  at: string;
  data: Record<string, unknown>;
}

const AUDITED = /^(permission\.|approval\.|run\.|phase\.|agent\.)/;

const describe = (e: RunEvent): string => {
  const d = e.data;
  if (e.type === 'permission.denied')
    return `${d['agent']} was denied ${d['tool']}: ${d['reason']}`;
  if (e.type === 'permission.auto_allowed')
    return `${d['tool']} (${d['kind']}) allowed automatically`;
  if (e.type === 'approval.requested') return `Asked you about ${d['tool'] ?? d['kind']}`;
  if (e.type === 'approval.resolved')
    return `You ${d['approved'] ? 'approved' : 'declined'} (${d['kind']})`;
  if (e.type === 'phase.changed') return `${d['from']} → ${d['to']}`;
  if (e.type === 'agent.started' || e.type === 'agent.finished') return String(d['agent']);
  return JSON.stringify(d);
};

export function ActivityView() {
  const { project } = useWorkspace();
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const root = project?.root;

  const load = useCallback(async () => {
    if (!root) return;
    try {
      const runs = (await api<RunView[]>('GET', '/v1/runs')).filter((r) => r.projectRoot === root);
      const latest = runs.at(-1);
      setEvents(latest ? await api<RunEvent[]>('GET', `/v1/runs/${latest.id}/events?after=0`) : []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'could not load the activity');
    } finally {
      setLoaded(true);
    }
  }, [root]);
  useEffect(() => {
    setLoaded(false);
    void load();
  }, [load]);

  if (!project)
    return <p className="p-3 text-muted-foreground">Open a project to see its activity.</p>;
  const rows = events.filter((e) => AUDITED.test(e.type));
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="activity-view">
      <div className="flex items-center gap-2 px-3 py-2">
        <span className="text-xs text-muted-foreground">
          Every permission decision and approval from the latest run.
        </span>
        <button
          aria-label="Refresh activity"
          title="Refresh activity"
          data-testid="activity-refresh"
          className="ml-auto flex size-6 items-center justify-center rounded hover:bg-accent"
          onClick={() => void load()}
        >
          <RefreshCw className="size-4" />
        </button>
      </div>
      {error && (
        <p role="alert" className="px-3 text-xs text-destructive">
          {error}
        </p>
      )}
      {loaded && rows.length === 0 && !error && (
        <p data-testid="activity-empty" className="px-3 text-xs text-muted-foreground">
          No runs yet for this project.
        </p>
      )}
      {rows.length > 0 && (
        <div
          tabIndex={0}
          role="region"
          aria-label="Activity log"
          className="min-h-0 flex-1 overflow-auto px-3"
        >
          <table className="w-full border-collapse text-xs">
            <tbody>
              {rows.map((e) => (
                <tr key={e.seq} data-testid="activity-row" data-type={e.type}>
                  <td className="whitespace-nowrap py-0.5 pr-3 font-mono text-muted-foreground">
                    {new Date(e.at).toLocaleTimeString()}
                  </td>
                  <td className="py-0.5 pr-3 font-mono">{e.type}</td>
                  <td className="py-0.5">{describe(e)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
