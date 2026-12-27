import { useState } from 'react';
import { Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

interface Reply {
  status: number;
  headers: Record<string, string>;
  body: string;
  truncated: boolean;
  durationMs: number;
}

export function ApiClientView() {
  const [method, setMethod] = useState<(typeof METHODS)[number]>('GET');
  const [url, setUrl] = useState('');
  const [body, setBody] = useState('');
  const [reply, setReply] = useState<Reply | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const headers = body.trim() ? { 'content-type': 'application/json' } : undefined;
      setReply(
        await api<Reply>('POST', '/v1/http', { method, url, body: body || undefined, headers }),
      );
    } catch (e) {
      setReply(null);
      setError(e instanceof Error ? e.message : 'the request failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-2 overflow-auto p-3" data-testid="api-view">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <select
          aria-label="Method"
          data-testid="api-method"
          value={method}
          onChange={(e) => setMethod(e.target.value as (typeof METHODS)[number])}
          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
        >
          {METHODS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <Input
          aria-label="URL"
          data-testid="api-url"
          placeholder="http://localhost:3000/api"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          className="h-8 flex-1 text-xs"
        />
        <Button
          type="submit"
          size="sm"
          className="h-8 gap-1 text-xs"
          data-testid="api-send"
          disabled={busy || !url}
        >
          <Send className="size-3.5" /> {busy ? 'Sending…' : 'Send'}
        </Button>
      </form>
      {method !== 'GET' && (
        <Textarea
          aria-label="Request body"
          data-testid="api-body"
          rows={3}
          placeholder="JSON body"
          className="resize-none font-mono text-xs"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      )}
      {error && (
        <p role="alert" data-testid="api-error" className="text-xs text-destructive">
          {error}
        </p>
      )}
      {reply && (
        <div className="space-y-1">
          <p data-testid="api-status" className="text-xs">
            {reply.status} · {reply.durationMs} ms{reply.truncated ? ' · truncated' : ''}
          </p>
          <pre
            tabIndex={0}
            aria-label="Response body"
            data-testid="api-response"
            className="max-h-60 overflow-auto whitespace-pre-wrap font-mono text-xs"
          >
            {reply.body}
          </pre>
        </div>
      )}
    </div>
  );
}
