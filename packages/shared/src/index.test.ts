import { describe, expect, it } from 'vitest';
import { AGENT_IDS, handoffSchema } from './index';

describe('shared', () => {
  it('defines exactly four agents', () => {
    expect(AGENT_IDS).toEqual(['planner', 'developer', 'tester', 'deployer']);
  });

  it('fills handoff defaults and rejects a handoff with no completed work', () => {
    const ok = handoffSchema.parse({ completedWork: 'did it', nextAction: 'test' });
    expect(ok.modifiedFiles).toEqual([]);
    expect(handoffSchema.safeParse({ completedWork: '', nextAction: 'x' }).success).toBe(false);
    expect(handoffSchema.safeParse({ completedWork: 'x' }).success).toBe(false);
  });
});
