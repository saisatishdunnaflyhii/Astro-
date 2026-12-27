import { randomUUID } from 'node:crypto';
import { spawn, type IPty } from 'node-pty';
import { childEnv } from '@astro/shared';

const MAX_BUFFER = 500_000;

interface Session {
  pty: IPty;
  data: string;
  /** Total characters ever produced; offsets stay valid after the buffer is trimmed. */
  total: number;
}

/** Shells in a pseudo-terminal. Output is polled by offset, so the renderer never holds a socket. */
export class TerminalService {
  private readonly sessions = new Map<string, Session>();

  open(cwd: string): string {
    const shell =
      process.platform === 'win32' ? 'powershell.exe' : (process.env['SHELL'] ?? '/bin/sh');
    const env = childEnv();
    const pty = spawn(shell, [], {
      name: 'xterm-256color',
      cols: 100,
      rows: 24,
      cwd,
      env: env as Record<string, string>,
    });
    const session: Session = { pty, data: '', total: 0 };
    pty.onData((chunk) => {
      session.data += chunk;
      session.total += chunk.length;
      if (session.data.length > MAX_BUFFER) session.data = session.data.slice(-MAX_BUFFER);
    });
    const id = randomUUID();
    this.sessions.set(id, session);
    return id;
  }

  read(id: string, after: number): { data: string; next: number } {
    const session = this.get(id);
    const start = session.total - session.data.length;
    return { data: session.data.slice(Math.max(0, after - start)), next: session.total };
  }

  write(id: string, data: string): void {
    this.get(id).pty.write(data);
  }

  resize(id: string, cols: number, rows: number): void {
    this.get(id).pty.resize(Math.max(2, cols), Math.max(1, rows));
  }

  close(id: string): void {
    const session = this.get(id);
    this.sessions.delete(id);
    try {
      session.pty.kill();
    } catch {
      /* already gone */
    }
  }

  async closeAll(): Promise<void> {
    for (const id of this.sessions.keys()) this.close(id);
  }

  private get(id: string): Session {
    const session = this.sessions.get(id);
    if (!session) throw new Error(`unknown terminal ${id}`);
    return session;
  }
}
