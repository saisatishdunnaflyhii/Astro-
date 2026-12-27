import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

export function StatusBar() {
  const [info, setInfo] = useState('');
  useEffect(() => {
    void Promise.all([window.astro.backend(), window.astro.appInfo()]).then(([backend, app]) =>
      setInfo(
        `${backend.running ? `Backend running · pid ${backend.pid}` : `Backend stopped: ${backend.error ?? 'unknown'}`} · Astro ${app.version} · Electron ${app.electron}`,
      ),
    );
  }, []);
  const [memory, setMemory] = useState<number | null>(null);
  useEffect(() => {
    const read = () =>
      void api<{ rssMb: number }>('GET', '/v1/health').then(
        (h) => setMemory(h.rssMb),
        () => setMemory(null),
      );
    read();
    const timer = setInterval(read, 15_000);
    return () => clearInterval(timer);
  }, []);
  return (
    <footer
      className="flex h-6 shrink-0 items-center border-t px-3 text-xs text-muted-foreground"
      data-testid="status-bar"
    >
      {info}
      {memory !== null && <span data-testid="backend-memory"> · Backend memory {memory} MB</span>}
    </footer>
  );
}
