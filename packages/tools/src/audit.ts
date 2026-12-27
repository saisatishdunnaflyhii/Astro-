import { spawn } from 'node:child_process';
import { childEnv } from '@astro/shared';

const ORDER = ['critical', 'high', 'moderate', 'low', 'info'] as const;
type Severity = (typeof ORDER)[number];

export interface AuditSummary {
  total: number;
  counts: Record<Severity, number>;
  worst: Array<{ name: string; severity: string; fixable: boolean }>;
}

interface NpmAudit {
  error?: { summary?: string };
  metadata?: { vulnerabilities?: Partial<Record<Severity | 'total', number>> };
  vulnerabilities?: Record<string, { name: string; severity: string; fixAvailable: unknown }>;
}

export function summarizeAudit(json: string): AuditSummary {
  let data: NpmAudit;
  try {
    data = JSON.parse(json) as NpmAudit;
  } catch {
    throw new Error('The audit did not return a result. Are you online?');
  }
  if (data.error) throw new Error(`npm audit: ${data.error.summary ?? 'failed'}`);
  const v = data.metadata?.vulnerabilities ?? {};
  const counts = Object.fromEntries(ORDER.map((s) => [s, v[s] ?? 0])) as Record<Severity, number>;
  const rank = (s: string) => ORDER.indexOf(s as Severity);
  const worst = Object.values(data.vulnerabilities ?? {})
    .map((x) => ({ name: x.name, severity: x.severity, fixable: Boolean(x.fixAvailable) }))
    .sort((a, b) => rank(a.severity) - rank(b.severity))
    .slice(0, 20);
  return { total: v.total ?? 0, counts, worst };
}

/** Contacts the npm registry, so it only runs when the user asks for it. */
export function runAudit(root: string): Promise<AuditSummary> {
  return new Promise((resolve, reject) => {
    const child = spawn('npm audit --json', { cwd: root, shell: true, env: childEnv() });
    let out = '';
    child.stdout.on('data', (c: Buffer) => (out += c.toString()));
    child.on('error', reject);
    child.on('close', () => {
      try {
        resolve(summarizeAudit(out));
      } catch (error) {
        reject(error);
      }
    });
  });
}
