import { Bot, ClipboardList, Code2, FlaskConical, Rocket, User } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AgentId } from '@/lib/types';

const LOOK: Record<AgentId | 'you' | 'system', { Icon: typeof Bot; tone: string }> = {
  planner: { Icon: ClipboardList, tone: 'bg-sky-500/15 text-sky-300' },
  developer: { Icon: Code2, tone: 'bg-primary/15 text-primary' },
  tester: { Icon: FlaskConical, tone: 'bg-emerald-500/15 text-emerald-300' },
  deployer: { Icon: Rocket, tone: 'bg-violet-500/15 text-violet-300' },
  you: { Icon: User, tone: 'bg-muted text-foreground' },
  system: { Icon: Bot, tone: 'bg-muted text-muted-foreground' },
};

export function AgentAvatar({
  who,
  className,
}: {
  who: AgentId | 'you' | 'system';
  className?: string;
}) {
  const { Icon, tone } = LOOK[who];
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-full',
        tone,
        className,
      )}
    >
      <Icon className="size-4" />
    </span>
  );
}
