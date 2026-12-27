import { useEffect, useState } from 'react';
import { useEditor } from '@/lib/editor';
import { monaco } from '@/lib/monaco';

interface Problem {
  key: string;
  path: string;
  line: number;
  message: string;
  severity: 'error' | 'warning' | 'info';
}

const severity = (s: monaco.MarkerSeverity): Problem['severity'] =>
  s === monaco.MarkerSeverity.Error
    ? 'error'
    : s === monaco.MarkerSeverity.Warning
      ? 'warning'
      : 'info';

export function useProblems(): Problem[] {
  const [problems, setProblems] = useState<Problem[]>([]);
  useEffect(() => {
    const read = () =>
      setProblems(
        monaco.editor
          .getModelMarkers({})
          .filter((m) => m.severity !== monaco.MarkerSeverity.Hint)
          .map((m, i) => ({
            key: `${m.resource.path}:${m.startLineNumber}:${i}`,
            path: m.resource.path.slice(1),
            line: m.startLineNumber,
            message: m.message,
            severity: severity(m.severity),
          })),
      );
    read();
    const sub = monaco.editor.onDidChangeMarkers(read);
    return () => sub.dispose();
  }, []);
  return problems;
}

export function ProblemsView({ problems }: { problems: Problem[] }) {
  const editor = useEditor();
  if (problems.length === 0) {
    return (
      <p data-testid="problems" className="p-3 text-muted-foreground">
        No problems found in the open files.
      </p>
    );
  }
  return (
    <ul data-testid="problems" className="overflow-auto p-1">
      {problems.map((p) => (
        <li key={p.key}>
          <button
            data-testid="problem"
            onClick={() => void editor.open(p.path)}
            className="flex w-full items-baseline gap-2 rounded px-2 py-1 text-left hover:bg-accent"
          >
            <span className={p.severity === 'error' ? 'text-destructive' : 'text-amber-400'}>
              {p.severity}
            </span>
            <span className="truncate">{p.message}</span>
            <span className="ml-auto shrink-0 text-muted-foreground">
              {p.path}:{p.line}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
