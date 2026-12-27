import { useCallback, useEffect, useState } from 'react';
import type { Job, JobKind, JobSummary } from '@astro/shared';
import { api } from './api';

/**
 * Starts a background job for a project and follows it. A job that was already running when the
 * view opened is picked up, so closing and reopening a tab does not lose it.
 */
export function useProjectJob(kind: JobKind, projectId: string | undefined, startPath: string) {
  const [job, setJob] = useState<Job | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const jobId = job?.status === 'running' ? job.id : null;

  useEffect(() => {
    setJob(null);
    setStartError(null);
    if (!projectId) return;
    let live = true;
    void api<JobSummary[]>('GET', '/v1/jobs').then(
      (all) => {
        const running = all.find(
          (j) => j.kind === kind && j.projectId === projectId && j.status === 'running',
        );
        if (live && running) setJob(running);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [kind, projectId]);

  useEffect(() => {
    if (!jobId) return;
    const timer = setInterval(() => {
      void api<Job>('GET', `/v1/jobs/${jobId}`).then(setJob, () => undefined);
    }, 500);
    return () => clearInterval(timer);
  }, [jobId]);

  const start = useCallback(async () => {
    setStartError(null);
    try {
      setJob(await api<Job>('POST', startPath));
    } catch (e) {
      setStartError(e instanceof Error ? e.message : 'could not start');
    }
  }, [startPath]);

  const cancel = useCallback(async () => {
    if (!jobId) return;
    try {
      setJob(await api<Job>('POST', `/v1/jobs/${jobId}/cancel`));
    } catch {
      // The job finished before the cancel arrived; the next poll shows how it ended.
    }
  }, [jobId]);

  return {
    job,
    running: job?.status === 'running',
    result: job?.status === 'done' ? job.result : undefined,
    error: startError ?? (job?.status === 'failed' ? (job.error ?? 'the job failed') : null),
    cancelled: job?.status === 'cancelled',
    start,
    cancel,
  };
}
