import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useEditor } from '@/lib/editor';
import { monaco } from '@/lib/monaco';
import { useWorkspace } from '@/lib/workspace';

const OPTIONS: monaco.editor.IStandaloneEditorConstructionOptions = {
  theme: 'astro-dark',
  automaticLayout: true,
  fontSize: 13,
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  renderWhitespace: 'selection',
  scrollbar: { vertical: 'hidden', horizontal: 'hidden', alwaysConsumeMouseWheel: false },
  overviewRulerLanes: 0,
  hideCursorInOverviewRuler: true,
};

const modelFor = (path: string, content: string) => {
  const uri = monaco.Uri.file(`/${path}`);
  return monaco.editor.getModel(uri) ?? monaco.editor.createModel(content, undefined, uri);
};

export function EditorArea() {
  const { project } = useWorkspace();
  const editor = useEditor();
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const latest = useRef(editor);
  latest.current = editor;

  useEffect(() => {
    const created = monaco.editor.create(host.current!, { ...OPTIONS, model: null });
    instance.current = created;
    created.addCommand(
      monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS,
      () => void latest.current.save(),
    );
    const sub = created.onDidChangeModelContent(() => {
      const model = created.getModel();
      const path = model?.uri.path.slice(1);
      if (
        model &&
        path &&
        model.getValue() !== latest.current.tabs.find((t) => t.path === path)?.content
      )
        latest.current.edit(path, model.getValue());
    });
    return () => {
      sub.dispose();
      created.dispose();
    };
  }, []);

  useEffect(() => {
    const tab = editor.tabs.find((t) => t.path === editor.active);
    instance.current?.setModel(tab ? modelFor(tab.path, tab.content) : null);
  }, [editor.active, editor.tabs.length]);

  useEffect(() => {
    const open = new Set(editor.tabs.map((t) => `/${t.path}`));
    for (const model of monaco.editor.getModels()) if (!open.has(model.uri.path)) model.dispose();
  }, [editor.tabs]);

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="editor-area">
      {editor.tabs.length === 0 && <div className="h-9 shrink-0 border-b" />}
      <ul
        aria-label="Open files"
        hidden={editor.tabs.length === 0}
        className="flex h-9 shrink-0 items-stretch overflow-x-auto border-b"
      >
        {editor.tabs.map((t) => (
          <li
            key={t.path}
            className={`group flex items-center gap-1 border-r pl-3 pr-1 ${editor.active === t.path ? 'bg-card text-foreground' : 'text-muted-foreground'}`}
          >
            <button
              aria-current={editor.active === t.path}
              data-testid="editor-tab"
              onClick={() => editor.activate(t.path)}
              className="flex h-full items-center gap-1.5"
            >
              {t.path.split('/').pop()}
              {editor.isDirty(t.path) && (
                <span
                  data-testid="dirty-dot"
                  role="img"
                  aria-label="unsaved changes"
                  className="size-1.5 rounded-full bg-primary"
                />
              )}
            </button>
            <button
              aria-label={`Close ${t.path}`}
              title="Close"
              onClick={() => editor.close(t.path)}
              className="flex size-5 items-center justify-center rounded hover:bg-accent"
            >
              <X className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
      {editor.error && (
        <p role="alert" className="border-b px-3 py-1 text-xs text-destructive">
          {editor.error}
        </p>
      )}
      <div className="relative min-h-0 flex-1">
        <div ref={host} className="absolute inset-0" />
        {editor.tabs.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-muted-foreground">
            {project ? 'Open a file from the explorer.' : 'Open a project to begin.'}
          </div>
        )}
      </div>
    </div>
  );
}
