export type JobKind = 'tests' | 'audit';
export type JobStatus = 'running' | 'done' | 'failed' | 'cancelled';

export interface Job {
  id: string;
  kind: JobKind;
  projectId: string;
  status: JobStatus;
  startedAt: string;
  finishedAt?: string;
  error?: string;
  result?: unknown;
}

export type JobSummary = Omit<Job, 'result'>;
