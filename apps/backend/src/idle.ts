export interface IdleState {
  now: number;
  lastActivity: number;
  idleMs: number;
  busy: boolean;
}

/** The backend exits only when idle checking is on, nothing is running, and nobody has called for a while. */
export const shouldShutDown = ({ now, lastActivity, idleMs, busy }: IdleState): boolean =>
  idleMs > 0 && !busy && now - lastActivity >= idleMs;
