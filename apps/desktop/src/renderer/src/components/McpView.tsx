import { useCallback, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { useWorkspace } from '@/lib/workspace';

interface Server {
  name: string;
  type: 'stdio' | 'http';
  command?: string;
  args?: string[];
  url?: string;
  envKeys: string[];
}

export function McpView() {
  const { project } = useWorkspace();
  const [servers, setServers] = useState<Server[]>([]);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [error, setError] = useState<string | null>(null);
  const base = project ? `/v1/projects/${project.id}/mcp` : null;

  const apply = useCallback((p: Promise<Server[]>) => {
    p.then((list) => {
      setServers(list);
      setError(null);
    }).catch((e: unknown) => setError(e instanceof Error ? e.message : 'the request failed'));
  }, []);
  useEffect(() => {
    if (base) apply(api<Server[]>('GET', base));
    else setServers([]);
  }, [base, apply]);

  if (!base)
    return <p className="p-3 text-muted-foreground">Open a project to manage MCP servers.</p>;

  const add = () => {
    const text = target.trim();
    const body = /^https?:\/\//.test(text)
      ? { name, url: text }
      : { name, command: text.split(/\s+/)[0], args: text.split(/\s+/).slice(1) };
    apply(
      api<Server[]>('POST', base, body).then((list) => {
        setName('');
        setTarget('');
        return list;
      }),
    );
  };

  return (
    <div className="flex h-full flex-col gap-2 overflow-auto p-3" data-testid="mcp-view">
      <p className="text-xs text-muted-foreground">
        Servers are saved in .mcp.json in your project and used by Claude Code. Every tool call from
        them still asks for your approval.
      </p>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <Input
          aria-label="Server name"
          data-testid="mcp-name"
          placeholder="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-8 w-32 text-xs"
        />
        <Input
          aria-label="Command or https URL"
          data-testid="mcp-target"
          placeholder="npx -y some-mcp-server  or  https://host/mcp"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          className="h-8 flex-1 text-xs"
        />
        <Button
          type="submit"
          size="sm"
          className="h-8 text-xs"
          data-testid="mcp-add"
          disabled={!name || !target}
        >
          Add server
        </Button>
      </form>
      {error && (
        <p role="alert" data-testid="mcp-error" className="text-xs text-destructive">
          {error}
        </p>
      )}
      {servers.length === 0 ? (
        <p className="text-xs text-muted-foreground">No MCP servers in this project.</p>
      ) : (
        <ul aria-label="MCP servers" className="space-y-1">
          {servers.map((s) => (
            <li key={s.name} data-testid="mcp-server" className="flex items-center gap-2 text-xs">
              <span className="font-medium">{s.name}</span>
              <span className="truncate font-mono text-muted-foreground">
                {s.url ?? [s.command, ...(s.args ?? [])].join(' ')}
              </span>
              <button
                aria-label={`Remove ${s.name}`}
                title={`Remove ${s.name}`}
                className="ml-auto flex size-6 items-center justify-center rounded hover:bg-accent"
                onClick={() =>
                  apply(api<Server[]>('DELETE', `${base}?name=${encodeURIComponent(s.name)}`))
                }
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
