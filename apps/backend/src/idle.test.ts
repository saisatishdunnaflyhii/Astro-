import { describe, expect, it } from 'vitest';
import { shouldShutDown } from './idle';

const base = { now: 100_000, lastActivity: 0, idleMs: 60_000, busy: false };
describe('shouldShutDown', () => {
  it('shuts down after the idle time with nothing running', () => {
    expect(shouldShutDown(base)).toBe(true);
  });
  it('stays up while a run is working', () => {
    expect(shouldShutDown({ ...base, busy: true })).toBe(false);
  });
  it('stays up after recent activity', () => {
    expect(shouldShutDown({ ...base, lastActivity: 90_000 })).toBe(false);
  });
  it('never shuts down when idle shutdown is off', () => {
    expect(shouldShutDown({ ...base, idleMs: 0 })).toBe(false);
  });
});
