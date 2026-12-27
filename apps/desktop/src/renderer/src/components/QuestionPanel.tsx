import { useState } from 'react';
import { MessageCircleQuestion } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { RunApproval } from '@/lib/types';

interface Props {
  approval: RunApproval;
  answer: (ok: boolean, feedback?: string) => void;
}

export function QuestionPanel({ approval, answer }: Props) {
  const options = approval.details?.options ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const choice = typed.trim() || picked;
  return (
    <div
      data-testid="approval"
      data-kind="question"
      className="space-y-2 rounded-xl border bg-card p-3"
    >
      <div className="flex items-center gap-2 text-sm font-semibold">
        <MessageCircleQuestion className="size-4 text-primary" />
        {approval.summary}
      </div>
      {options.length > 0 && (
        <ol className="space-y-1" aria-label="Options">
          {options.map((option, i) => (
            <li key={option}>
              <button
                type="button"
                data-testid="question-option"
                aria-pressed={picked === option}
                onClick={() => {
                  setPicked(option);
                  setTyped('');
                }}
                className="flex min-h-8 w-full items-center gap-2 rounded-md border px-2 text-left hover:bg-accent aria-pressed:border-primary aria-pressed:bg-accent"
              >
                <span className="text-muted-foreground">{i + 1}.</span>
                {option}
              </button>
            </li>
          ))}
        </ol>
      )}
      <Input
        aria-label="Your own answer"
        data-testid="question-text"
        placeholder="Or type your own answer"
        value={typed}
        onChange={(e) => {
          setTyped(e.target.value);
          setPicked(null);
        }}
      />
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" data-testid="question-skip" onClick={() => answer(false)}>
          Skip
        </Button>
        <Button
          size="sm"
          data-testid="question-continue"
          disabled={!choice}
          onClick={() => answer(true, choice ?? undefined)}
        >
          Continue
        </Button>
      </div>
    </div>
  );
}
