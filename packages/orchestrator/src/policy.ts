import { realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { AgentId } from '@astro/shared';

export type ToolKind =
  'read' | 'write' | 'shell' | 'network' | 'dependency' | 'destructive' | 'deploy' | 'other';

export interface ToolRequest {
  agent: AgentId;
  tool: string;
  input: Record<string, unknown>;
}

export interface PolicyDecision {
  decision: 'allow' | 'deny' | 'ask';
  kind: ToolKind;
  reason: string;
}

const SHELL_PATTERNS: Array<[ToolKind, RegExp]> = [
  [
    'deploy',
    /\b(vercel|netlify|firebase|wrangler|kubectl|terraform)\b.*\b(deploy|apply|publish)\b|\b(npm|yarn|pnpm)\s+publish\b|\bdocker\s+push\b/i,
  ],
  [
    'dependency',
    /\b(npm|yarn|pnpm|bun)\s+(i|install|add|update|upgrade|remove|uninstall)\b|\b(pip3?|uv|poetry|cargo|go|gem|composer)\s+(install|add|get)\b/i,
  ],
  [
    'destructive',
    /\b(rm|rmdir|del|erase|rd|format|mkfs|shred)\b|remove-item|git\s+(reset\s+--hard|clean|push\s+.*--force)/i,
  ],
  [
    'network',
    /\b(curl|wget|invoke-webrequest|invoke-restmethod|iwr|irm|ssh|scp|ftp|nc|ping|nslookup)\b|git\s+(clone|push|pull|fetch)/i,
  ],
];
const PLANNER_FOLDERS = new Set([
  'planning',
  'requirements',
  'architecture',
  'design',
  'tasks',
  'docs',
]);
const isPlanningPath = (segments: string[]) =>
  PLANNER_FOLDERS.has(segments[0] ?? '') ||
  (segments.length === 1 && /\.md$/i.test(segments[0] ?? ''));

/** Windows ignores case, trailing dots and spaces, and `:stream` suffixes, so names are compared without them. */
const canonical = (segment: string) =>
  segment
    .replace(/:.*$/, '')
    .replace(/[. ]+$/, '')
    .toLowerCase();

/** The real location of a path that may not exist yet: links are followed up to the first part that does. */
function realLocation(target: string): string {
  const missing: string[] = [];
  let existing = target;
  for (;;) {
    try {
      return join(realpathSync(existing), ...missing.reverse());
    } catch {
      const parent = dirname(existing);
      if (parent === existing) return target;
      missing.push(existing.slice(parent.length).replace(/^[\\/]+/, ''));
      existing = parent;
    }
  }
}

const SEARCH_SELECTOR: Record<string, string> = { glob: 'pattern', grep: 'glob' };
const leavesProject = (selector: string) =>
  isAbsolute(selector) || /^[a-z]:/i.test(selector) || selector.split(/[\\/]/).includes('..');

const SHELL_TOOLS = new Set(['bash', 'powershell', 'shell', 'cmd']);
const READ_TOOLS = new Set(['read', 'glob', 'grep', 'ls']);
const WRITE_TOOLS = new Set(['write', 'edit', 'multiedit', 'notebookedit']);
const NETWORK_TOOLS = new Set(['webfetch', 'websearch']);

export function classify(request: ToolRequest): ToolKind {
  const tool = request.tool.toLowerCase();
  if (READ_TOOLS.has(tool)) return 'read';
  if (WRITE_TOOLS.has(tool)) return 'write';
  if (NETWORK_TOOLS.has(tool)) return 'network';
  if (SHELL_TOOLS.has(tool)) {
    const command = String(request.input['command'] ?? '');
    for (const [kind, pattern] of SHELL_PATTERNS) if (pattern.test(command)) return kind;
    return 'shell';
  }
  return 'other';
}

/** Decides allow, deny or ask. These are heuristics for asking the user; the OS sandbox is the boundary. */
export class PermissionPolicy {
  constructor(private readonly options: { projectRoot: string }) {}

  evaluate(request: ToolRequest): PolicyDecision {
    const kind = classify(request);
    const ask = (reason: string): PolicyDecision => ({ decision: 'ask', kind, reason });
    const deny = (reason: string): PolicyDecision => ({ decision: 'deny', kind, reason });

    if (kind === 'read') {
      const where = this.locate(request);
      if (where && !where.inside) return ask('read outside the project folder');
      const selector = request.input[SEARCH_SELECTOR[request.tool.toLowerCase()] ?? ''];
      if (typeof selector === 'string') {
        if (leavesProject(selector)) return ask('search outside the project folder');
        if (/\.env/i.test(selector)) return ask('environment files may hold secrets');
      }
      if (where?.segments.some((s) => s.startsWith('.env')))
        return ask('environment files may hold secrets');
      return { decision: 'allow', kind, reason: 'read inside the project' };
    }
    if (kind === 'write') {
      const where = this.locate(request);
      if (!where) return ask('write without a file path');
      if (!where.inside) return deny('writes outside the project folder are forbidden');
      if (where.segments.includes('.git')) return deny('writes inside .git are forbidden');
      if (where.segments.includes('.astro')) return deny('writes inside .astro are forbidden');
      if (request.agent === 'planner' && !isPlanningPath(where.segments))
        return deny('the planner may only write documentation');
      if (where.segments.some((s) => s.startsWith('.env')))
        return ask('environment files may hold secrets');
      return { decision: 'allow', kind, reason: 'write inside the project' };
    }
    return ask(
      kind === 'other' ? `unknown tool "${request.tool}"` : `${kind} action needs approval`,
    );
  }

  private locate(request: ToolRequest) {
    const raw = request.input['file_path'] ?? request.input['path'];
    if (typeof raw !== 'string' || raw === '') return null;
    const root = realLocation(resolve(this.options.projectRoot));
    const rel = relative(root, realLocation(resolve(root, raw)));
    const inside = !rel.startsWith('..') && !isAbsolute(rel);
    return { inside, segments: rel.split(sep).map(canonical) };
  }
}
