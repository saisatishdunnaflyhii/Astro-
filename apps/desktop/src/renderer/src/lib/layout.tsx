import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

export type SideView = 'explorer' | 'projects';
export type Center = 'editor' | 'run' | 'dashboard';

interface Layout {
  side: SideView;
  center: Center;
  panelOpen: boolean;
  chatOpen: boolean;
  aboutOpen: boolean;
  updateOpen: boolean;
  setSide(view: SideView): void;
  setCenter(center: Center): void;
  setPanelOpen(open: boolean): void;
  setChatOpen(open: boolean): void;
  setAboutOpen(open: boolean): void;
  setUpdateOpen(open: boolean): void;
}

const Context = createContext<Layout | null>(null);

export function useLayout(): Layout {
  const value = useContext(Context);
  if (!value) throw new Error('useLayout needs a LayoutProvider');
  return value;
}

export function LayoutProvider({ children }: { children: ReactNode }) {
  const [side, setSide] = useState<SideView>('explorer');
  const [center, setCenter] = useState<Center>('editor');
  const [panelOpen, setPanelOpen] = useState(true);
  const [chatOpen, setChatOpen] = useState(true);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [updateOpen, setUpdateOpen] = useState(false);
  const value = useMemo(
    () => ({
      side,
      center,
      panelOpen,
      chatOpen,
      aboutOpen,
      updateOpen,
      setSide,
      setCenter,
      setPanelOpen,
      setChatOpen,
      setAboutOpen,
      setUpdateOpen,
    }),
    [side, center, panelOpen, chatOpen, aboutOpen, updateOpen],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
