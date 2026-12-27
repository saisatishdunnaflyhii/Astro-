import type { CSSProperties, ReactNode } from 'react';

export interface AgentGateProps {
  title?: string;
  description?: string;
  icon?: ReactNode;
  decision?: 'allow' | 'deny' | null;
  defaultScope?: 'once' | 'session';
  showScope?: boolean;
  reversible?: boolean;
  onDecision?: (decision: 'allow' | 'deny' | null, scope: 'once' | 'session') => void;
  onScopeChange?: (scope: 'once' | 'session') => void;
  width?: number;
  radius?: number;
  duration?: number;
  folderColor?: string;
  surfaceColor?: string;
  color?: string;
  className?: string;
  style?: CSSProperties;
}
declare const AgentGate: (props: AgentGateProps) => ReactNode;
export default AgentGate;
