import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { toPreviewUrl } from '@astro/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function PreviewView() {
  const [text, setText] = useState('');
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  const open = () => {
    const next = toPreviewUrl(text);
    setError(next ? null : 'Enter a port or a localhost address, for example 3000');
    if (next) {
      setUrl(next);
      setReload((n) => n + 1);
    }
  };

  return (
    <div className="flex h-full flex-col gap-2 p-3" data-testid="preview-view">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          open();
        }}
      >
        <Input
          aria-label="Preview address"
          data-testid="preview-url"
          placeholder="3000 or localhost:5173"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="h-8 flex-1 text-xs"
        />
        <Button type="submit" size="sm" className="h-8 gap-1 text-xs" data-testid="preview-open">
          <RefreshCw className="size-3.5" /> {url ? 'Reload' : 'Open'}
        </Button>
      </form>
      {error && (
        <p role="alert" data-testid="preview-error" className="text-xs text-destructive">
          {error}
        </p>
      )}
      {url ? (
        <iframe
          key={reload}
          title="App preview"
          data-testid="preview-frame"
          src={url}
          sandbox="allow-scripts allow-forms allow-same-origin"
          className="min-h-0 flex-1 rounded-md border bg-white"
        />
      ) : (
        <p className="text-xs text-muted-foreground">
          Shows the app you are building while it runs on this computer.
        </p>
      )}
    </div>
  );
}
