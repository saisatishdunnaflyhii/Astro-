import { useState } from 'react';
import { Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { useWorkspace } from '@/lib/workspace';

interface Table {
  name: string;
  rows: number;
}
interface Result {
  columns: string[];
  rows: unknown[][];
  truncated: boolean;
}

export function DatabaseView() {
  const { project } = useWorkspace();
  const [path, setPath] = useState('');
  const [tables, setTables] = useState<Table[]>([]);
  const [sql, setSql] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const base = project ? `/v1/projects/${project.id}/db` : null;

  if (!base)
    return <p className="p-3 text-muted-foreground">Open a project to browse a database.</p>;

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : 'the request failed');
  const open = () => {
    setError(null);
    setResult(null);
    api<Table[]>('GET', `${base}/tables?path=${encodeURIComponent(path)}`).then(setTables, (e) => {
      setTables([]);
      fail(e);
    });
  };
  const run = (query: string) => {
    setError(null);
    setSql(query);
    api<Result>('POST', `${base}/query`, { path, sql: query }).then(setResult, (e) => {
      setResult(null);
      fail(e);
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 p-3" data-testid="db-view">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          open();
        }}
      >
        <Input
          aria-label="Database file"
          data-testid="db-path"
          placeholder="Path to a SQLite file, for example data/app.db"
          value={path}
          onChange={(e) => setPath(e.target.value)}
          className="h-8 flex-1 text-xs"
        />
        <Button
          type="submit"
          size="sm"
          className="h-8 text-xs"
          data-testid="db-open"
          disabled={!path}
        >
          Open (read-only)
        </Button>
      </form>
      {tables.length > 0 && (
        <ul aria-label="Tables" className="flex flex-wrap gap-1">
          {tables.map((t) => (
            <li key={t.name}>
              <button
                data-testid="db-table"
                className="rounded-md border px-2 py-1 text-xs hover:bg-accent"
                onClick={() => run(`select * from "${t.name.replace(/"/g, '""')}"`)}
              >
                {t.name} ({t.rows})
              </button>
            </li>
          ))}
        </ul>
      )}
      {tables.length > 0 && (
        <div className="flex gap-2">
          <Textarea
            aria-label="SQL query"
            data-testid="db-sql"
            rows={2}
            placeholder="select …"
            className="resize-none font-mono text-xs"
            value={sql}
            onChange={(e) => setSql(e.target.value)}
          />
          <Button
            size="sm"
            className="h-8 gap-1 text-xs"
            data-testid="db-run"
            disabled={!sql.trim()}
            onClick={() => run(sql)}
          >
            <Play className="size-3.5" /> Run
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" data-testid="db-error" className="text-xs text-destructive">
          {error}
        </p>
      )}
      {result && (
        <div
          tabIndex={0}
          role="region"
          aria-label="Query results"
          className="min-h-0 flex-1 overflow-auto"
        >
          <table data-testid="db-result" className="w-full border-collapse text-xs">
            <thead>
              <tr>
                {result.columns.map((c) => (
                  <th key={c} className="border-b px-2 py-1 text-left font-medium">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td key={j} className="border-b px-2 py-1 font-mono">
                      {cell === null ? 'null' : String(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {result.truncated && (
            <p className="p-2 text-xs text-muted-foreground">Showing the first rows only.</p>
          )}
        </div>
      )}
    </div>
  );
}
