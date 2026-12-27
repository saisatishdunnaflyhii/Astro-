import { useEffect, useState } from 'react';
import { Settings } from 'lucide-react';
import { api } from '@/lib/api';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useLayout } from '@/lib/layout';

export function SettingsMenu() {
  const layout = useLayout();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Settings"
        title="Settings"
        data-testid="settings"
        className="flex size-7 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <Settings className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuItem onSelect={() => layout.setPanelOpen(true)}>
          Open terminal
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => layout.setChatOpen(!layout.chatOpen)}>
          {layout.chatOpen ? 'Hide' : 'Show'} chat
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem data-testid="settings-about" onSelect={() => layout.setAboutOpen(true)}>
          About Astro
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AboutDialog() {
  const layout = useLayout();
  return (
    <AlertDialog open={layout.aboutOpen} onOpenChange={layout.setAboutOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>About Astro</AlertDialogTitle>
          <AlertDialogDescription>
            An AI development IDE. An orchestrator runs four agents one at a time: Planner,
            Developer, Tester and Deployer. Every action they take goes through your approval rules.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction>Close</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

type UpdateState =
  | { status: 'checking' }
  | { status: 'error'; message: string }
  | { status: 'current' }
  | { status: 'available'; version: string; url?: string; notes?: string };

export function UpdateDialog() {
  const layout = useLayout();
  const [state, setState] = useState<UpdateState>({ status: 'checking' });
  useEffect(() => {
    if (!layout.updateOpen) return;
    setState({ status: 'checking' });
    void window.astro
      .appInfo()
      .then((app) =>
        api<{ available: boolean; version?: string; url?: string; notes?: string }>(
          'POST',
          '/v1/update-check',
          { current: app.version },
        ),
      )
      .then((r) =>
        setState(
          r.available
            ? { status: 'available', version: r.version!, url: r.url, notes: r.notes }
            : { status: 'current' },
        ),
      )
      .catch((e: unknown) =>
        setState({ status: 'error', message: e instanceof Error ? e.message : 'check failed' }),
      );
  }, [layout.updateOpen]);

  const text =
    state.status === 'checking'
      ? 'Checking…'
      : state.status === 'error'
        ? state.message
        : state.status === 'current'
          ? 'You are on the latest version.'
          : `Version ${state.version} is available.${state.notes ? ` ${state.notes}` : ''}${state.url ? ` Download: ${state.url}` : ''}`;
  return (
    <AlertDialog open={layout.updateOpen} onOpenChange={layout.setUpdateOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Check for updates</AlertDialogTitle>
          <AlertDialogDescription data-testid="update-result">{text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction>Close</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
