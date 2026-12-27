import { useEffect, useState } from 'react';
import { CircleCheck, CircleX, Play, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useProjectJob } from '@/lib/jobs';
import { useWorkspace } from '@/lib/workspace';

interface TestRun {
  ok: boolean;
  exitCode: number | null;
  passed: number | null;
  failed: number | null;
  output: string;
  durationMs: number;
}

export function TestsView() {
  const { project } = useWorkspace();
  const [last, setLast] = useState<TestRun | null>(null);
  const url = project ? `/v1/projects/${project.id}/tests` : '';
  const {
    running,
    result: fresh,
    error,
    cancelled,
    start,
    cancel,
  } = useProjectJob('tests', project?.id, url);
  const result = (fresh as TestRun | undefined) ?? last;

  useEffect(() => {
    setLast(null);
    if (url) void api<TestRun | null>('GET', url).then(setLast, () => undefined);
  }, [url]);

  if (!project)
    return <p className="p-3 text-muted-foreground">Open a project to run its tests.</p>;
  return (
    <div className="flex h-full flex-col" data-testid="tests-view">
      <div className="flex items-center gap-3 px-3 py-2">
        <Button
          size="sm"
          variant="outline"
          className="h-7 gap-1 text-xs"
          data-testid="tests-run"
          disabled={running}
          onClick={() => void start()}
        >
          <Play className="size-3.5" /> {running ? 'Running…' : 'Run tests'}
        </Button>
        {running && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-xs"
            data-testid="tests-cancel"
            onClick={() => void cancel()}
          >
            <Square className="size-3.5" /> Cancel
          </Button>
        )}
        {cancelled && (
          <span data-testid="tests-cancelled" className="text-xs text-muted-foreground">
            Cancelled.
          </span>
        )}
        {result && (
          <span
            data-testid="tests-summary"
            data-ok={result.ok}
            className={`flex items-center gap-1 text-xs ${result.ok ? 'text-foreground' : 'text-destructive'}`}
          >
            {result.ok ? <CircleCheck className="size-4" /> : <CircleX className="size-4" />}
            {result.passed ?? '?'} passed · {result.failed ?? '?'} failed ·{' '}
            {(result.durationMs / 1000).toFixed(1)}s
          </span>
        )}
        {error && (
          <span role="alert" className="text-xs text-destructive">
            {error}
          </span>
        )}
      </div>
      {result && (
        <pre
          tabIndex={0}
          aria-label="Test output"
          data-testid="tests-output"
          className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap px-3 pb-2 font-mono text-xs"
        >
          {result.output}
        </pre>
      )}
    </div>
  );
}
