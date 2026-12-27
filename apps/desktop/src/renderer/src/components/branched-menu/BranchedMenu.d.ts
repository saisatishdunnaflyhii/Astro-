import type { ReactNode } from 'react';

export interface BranchedMenuItem {
  label: string;
  value?: string;
  icon?: unknown;
  children?: { value: string; label: string; icon?: unknown }[];
}
export interface BranchedMenuProps {
  items?: BranchedMenuItem[];
  defaultOpen?: number | number[];
  defaultActive?: string;
  onSelect?: (value: string, item: unknown) => void;
  onToggle?: (index: number, open: boolean) => void;
  color?: string;
  accentColor?: string;
  lineColor?: string;
  width?: number;
  rowHeight?: number;
  indent?: number;
  trunk?: number;
  radius?: number;
  lineWidth?: number;
  fontSize?: number;
  drawDuration?: number;
  foldDuration?: number;
  className?: string;
}
declare const BranchedMenu: (props: BranchedMenuProps) => ReactNode;
export default BranchedMenu;
