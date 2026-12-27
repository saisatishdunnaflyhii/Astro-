import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { useProjectJob } from '@/lib/jobs';
import { useWorkspace } from '@/lib/workspace';

interface Audit {
  total: number;
  counts: Record<string, number>;
  worst: Array<{ name: string; severity: string; fixable: boolean }>;
}

const BUMPS = ['patch', 'minor', 'major'] as const;

export function ReleaseView() {
  const { project } = useWorkspace();
  const [bump, setBump] = useState<(typeof BUMPS)[number]>('patch');
  const [notes, setNotes] = useState('');
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const job = useProjectJob('audit', project?.id, `/v1/projects/${project?.id}/audit`);
  const audit = (job.result as Audit | undefined) ?? null;
  const shown = job.error ? { text: job.error, error: true } : message;
  const base = project ? `/v1/projects/${project.id}/release` : null;

  const call = async (
    path: string,
    body?: unknown,
    ok?: (r: { from: string; to: string }) => string,
  ) => {
    try {
      const result = await api<{ from: string; to: string }>('POST', path, body);
      setMessage({ text: ok ? ok(result) : 'Rolled back to the previous version.', error: false });
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : 'the release step failed', error: true });
    }
  };

  if (!base)
    return <p className="p-3 text-muted-foreground">Open a project to prepare a release.</p>;
  return (
    <div className="flex h-full flex-col gap-2 overflow-auto p-3" data-testid="release-view">
      <p className="text-xs text-muted-foreground">
        Bumps the version in package.json and adds a CHANGELOG.md entry. Nothing is published or
        deployed.
      </p>
      <div className="flex items-center gap-2">
        <label htmlFor="release-bump" className="text-xs">
          Bump
        </label>
        <select
          id="release-bump"
          data-testid="release-bump"
          value={bump}
          onChange={(e) => setBump(e.target.value as (typeof BUMPS)[number])}
          className="h-7 rounded-md border border-input bg-background px-2 text-xs"
        >
          {BUMPS.map((b) => (
            <option key={b}>{b}</option>
          ))}
        </select>
        <Button
          size="sm"
          className="h-7 text-xs"
          data-testid="release-prepare"
          onClick={() =>
            void call(
              base,
              {
                bump,
                notes: notes
                  .split('\n')
                  .map((n) => n.trim())
                  .filter(Boolean),
              },
              (r) => `Version ${r.from} → ${r.to}; changelog updated.`,
            )
          }
        >
          Prepare release
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-7 text-xs"
          data-testid="release-rollback"
          onClick={() => void call(`${base}/rollback`)}
        >
          Roll back
        </Button>
      </div>
      <Textarea
        aria-label="Release notes, one per line"
        data-testid="release-notes"
        rows={3}
        placeholder="Release notes, one per line"
        className="resize-none"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          className="h-7 text-xs"
          data-testid="audit-run"
          disabled={job.running}
          onClick={() => void job.start()}
        >
          {job.running ? 'Checking…' : 'Check dependencies for known vulnerabilities'}
        </Button>
        {job.running && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs"
            data-testid="audit-cancel"
            onClick={() => void job.cancel()}
          >
            Cancel
          </Button>
        )}
        <span className="text-xs text-muted-foreground">Contacts the npm registry.</span>
      </div>
      {audit && (
        <div data-testid="audit-result" className="text-xs">
          <p>
            {audit.total === 0
              ? 'No known vulnerabilities.'
              : `${audit.total} known vulnerabilities: ${audit.counts.critical} critical, ${audit.counts.high} high, ${audit.counts.moderate} moderate, ${audit.counts.low} low.`}
          </p>
          <ul>
            {audit.worst.map((w) => (
              <li key={w.name}>
                {w.name} ({w.severity}){w.fixable ? ', fix available' : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
      {shown && (
        <p
          role={shown.error ? 'alert' : 'status'}
          data-testid="release-message"
          className={shown.error ? 'text-xs text-destructive' : 'text-xs'}
        >
          {shown.text}
        </p>
      )}
    </div>
  );
}
