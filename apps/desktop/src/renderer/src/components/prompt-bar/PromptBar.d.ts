import type { ReactNode } from 'react';

export interface PromptItem {
  key: string;
  name: string;
  description?: string;
  icon?: unknown;
  attach?: boolean;
  tag?: string;
}
export interface PromptBarProps {
  placeholder?: string;
  sources?: PromptItem[];
  commands?: PromptItem[];
  models?: PromptItem[];
  defaultModel?: string;
  efforts?: string[];
  defaultEffort?: string;
  onEffortChange?: (effort: string) => void;
  busy?: boolean;
  inputDisabled?: boolean;
  onSend?: (text: string, extra: Record<string, unknown>) => void;
  onStop?: () => void;
  onAttach?: (...args: unknown[]) => void;
  onDictate?: (...args: unknown[]) => void;
  background?: string;
  color?: string;
  menuBackground?: string;
  sparkColor?: string;
  sparkBoost?: number;
  width?: number;
  radius?: number;
  maxRows?: number;
  morphDuration?: number;
  squash?: number;
  tilt?: number;
  pressScale?: number;
  className?: string;
}
declare const PromptBar: (props: PromptBarProps) => ReactNode;
export default PromptBar;
