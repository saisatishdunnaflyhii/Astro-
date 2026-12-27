import { useEffect, useState } from 'react';
import { api } from './api';
import type { RunEvent } from './types';

interface Feed {
  events: RunEvent[];
  subscribers: Set<(events: RunEvent[]) => void>;
  timer: ReturnType<typeof setInterval>;
}
const feeds = new Map<string, Feed>();

/** One poller per run, shared by every component that shows its events. */
function subscribe(runId: string, listener: (events: RunEvent[]) => void): () => void {
  let feed = feeds.get(runId);
  if (!feed) {
    const created: Feed = {
      events: [],
      subscribers: new Set(),
      timer: setInterval(() => void poll(runId), 700),
    };
    feeds.set(runId, created);
    feed = created;
    void poll(runId);
  }
  feed.subscribers.add(listener);
  listener(feed.events);
  return () => {
    feed.subscribers.delete(listener);
    if (feed.subscribers.size === 0) {
      clearInterval(feed.timer);
      feeds.delete(runId);
    }
  };
}

async function poll(runId: string): Promise<void> {
  const feed = feeds.get(runId);
  if (!feed) return;
  const after = feed.events.at(-1)?.seq ?? 0;
  try {
    const fresh = await api<RunEvent[]>('GET', `/v1/runs/${runId}/events?after=${after}`);
    if (fresh.length === 0 || feeds.get(runId) !== feed) return;
    feed.events = [...feed.events, ...fresh];
    feed.subscribers.forEach((fn) => fn(feed.events));
  } catch {
    // The backend may be restarting; the next poll tries again.
  }
}

/** Everything the agents of one run have said and done so far. */
export function useRunEvents(runId: string | undefined): RunEvent[] {
  const [events, setEvents] = useState<RunEvent[]>([]);
  useEffect(() => {
    setEvents([]);
    return runId ? subscribe(runId, setEvents) : undefined;
  }, [runId]);
  return events;
}

/** Re-renders every second so elapsed times stay current. */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}
