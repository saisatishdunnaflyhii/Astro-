import { describe, expect, it } from 'vitest';
import { summarizeAudit } from './audit';

describe('summarizeAudit', () => {
  it('counts vulnerabilities by severity and lists the worst packages', () => {
    const out = summarizeAudit(
      JSON.stringify({
        metadata: {
          vulnerabilities: { info: 0, low: 1, moderate: 2, high: 1, critical: 1, total: 5 },
        },
        vulnerabilities: {
          lodash: { name: 'lodash', severity: 'critical', fixAvailable: true },
          minimist: { name: 'minimist', severity: 'low', fixAvailable: false },
          axios: {
            name: 'axios',
            severity: 'high',
            fixAvailable: { name: 'axios', version: '1.8.0' },
          },
        },
      }),
    );
    expect(out.total).toBe(5);
    expect(out.counts).toMatchObject({ critical: 1, high: 1, moderate: 2, low: 1 });
    expect(out.worst.map((w) => w.name)).toEqual(['lodash', 'axios', 'minimist']);
    expect(out.worst[1]).toMatchObject({ severity: 'high', fixable: true });
    expect(out.worst[2]!.fixable).toBe(false);
  });
  it('reports a clean project', () => {
    const out = summarizeAudit(
      JSON.stringify({ metadata: { vulnerabilities: { total: 0 } }, vulnerabilities: {} }),
    );
    expect(out.total).toBe(0);
    expect(out.worst).toEqual([]);
  });
  it('surfaces npm errors such as a missing lockfile', () => {
    expect(() =>
      summarizeAudit(JSON.stringify({ error: { summary: 'requires an existing lockfile' } })),
    ).toThrow(/lockfile/);
  });
  it('rejects output that is not JSON', () => {
    expect(() => summarizeAudit('npm ERR! offline')).toThrow(/audit/i);
  });
});
