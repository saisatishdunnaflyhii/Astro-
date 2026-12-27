import { useEffect, useRef } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { api } from '@/lib/api';

const sessions = new Map<string, string>();

export async function killShell(projectId: string): Promise<void> {
  const id = sessions.get(projectId);
  sessions.delete(projectId);
  if (id) await api('DELETE', `/v1/terminals/${id}`).catch(() => undefined);
}

/** One shell per project, kept alive while the panel is hidden or the project is switched away. */
export function TerminalView({ projectId, restart }: { projectId: string; restart: number }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const term = new Terminal({
      fontSize: 13,
      fontFamily: 'Cascadia Mono, Consolas, monospace',
      cursorBlink: true,
      allowTransparency: true,
      theme: { background: '#00000000', foreground: '#e6e6e6', cursor: '#d97757' },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host.current!);
    fit.fit();

    let disposed = false;
    let id = sessions.get(projectId);
    let offset = 0;
    const timer = setInterval(async () => {
      if (!id) return;
      try {
        const out = await api<{ data: string; next: number }>(
          'GET',
          `/v1/terminals/${id}/output?after=${offset}`,
        );
        offset = out.next;
        if (out.data && !disposed) term.write(out.data);
      } catch {
        /* the shell ended; the next restart opens a new one */
      }
    }, 80);

    void (async () => {
      if (!id) {
        const made = await api<{ id: string }>('POST', `/v1/projects/${projectId}/terminals`);
        id = made.id;
        sessions.set(projectId, id);
      }
      if (disposed) return;
      await api('POST', `/v1/terminals/${id}/resize`, { cols: term.cols, rows: term.rows }).catch(
        () => undefined,
      );
    })();

    const input = term.onData(
      (data) =>
        id && void api('POST', `/v1/terminals/${id}/input`, { data }).catch(() => undefined),
    );
    let resizeTimer: ReturnType<typeof setTimeout> | undefined;
    const observer = new ResizeObserver(() => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (!host.current || host.current.clientWidth === 0) return;
        fit.fit();
        if (id)
          void api('POST', `/v1/terminals/${id}/resize`, {
            cols: term.cols,
            rows: term.rows,
          }).catch(() => undefined);
      }, 100);
    });
    observer.observe(host.current!);

    return () => {
      disposed = true;
      clearInterval(timer);
      clearTimeout(resizeTimer);
      observer.disconnect();
      input.dispose();
      term.dispose();
    };
  }, [projectId, restart]);

  return <div ref={host} data-testid="terminal" className="h-full w-full px-2 pt-1" />;
}
