import { lstatSync, readlinkSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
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

const MAX_LINK_HOPS = 40;

/** The real location of a path that may not exist yet. Links, including dangling ones, are followed by hand. */
function realLocation(target: string): string {
  const missing: string[] = [];
  let existing = target;
  for (let hops = 0; hops <= MAX_LINK_HOPS;) {
    const info = lstatSync(existing, { throwIfNoEntry: false });
    if (info?.isSymbolicLink()) {
      hops += 1;
      existing = resolve(realpathSync.native(dirname(existing)), readlinkSync(existing));
    } else if (info) {
      return join(realpathSync.native(existing), ...missing.reverse());
    } else {
      const parent = dirname(existing);
      if (parent === existing) return target;
      missing.push(basename(existing));
      existing = parent;
    }
  }
  throw new Error('too many links');
}

const SEARCH_SELECTOR: Record<string, string> = { glob: 'pattern', grep: 'glob' };

/** Why a Glob/Grep file selector needs the user's say, judged on what it could expand to. */
function selectorRisk(selector: string): string | null {
  if (isAbsolute(selector) || /^[a-z]:/i.test(selector) || /\.\./.test(selector))
    return 'search outside the project folder';
  if (
    /\.env/i.test(selector) ||
    /(^|[\\/])\.[^\\/]*[*?[{]/.test(selector) ||
    /[{,[]\./.test(selector)
  )
    return 'environment files may hold secrets';
  return null;
}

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
      const risk = typeof selector === 'string' ? selectorRisk(selector) : null;
      if (risk) return ask(risk);
      if (where?.short) return ask('short file names can hide protected files');
      if (where?.segments.some((s) => s.startsWith('.env')))
        return ask('environment files may hold secrets');
      return { decision: 'allow', kind, reason: 'read inside the project' };
    }
    if (kind === 'write') {
      const where = this.locate(request);
      if (!where) return ask('write without a file path');
      if (!where.inside) return deny('writes outside the project folder are forbidden');
      if (where.short) return deny('short file names are not allowed');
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
    try {
      const root = realLocation(resolve(this.options.projectRoot));
      const rel = relative(root, realLocation(resolve(root, raw)));
      const inside = !rel.startsWith('..') && !isAbsolute(rel);
      const segments = rel.split(sep).map(canonical);
      const short = process.platform === 'win32' && segments.some((s) => /~\d/.test(s));
      return { inside, segments, short };
    } catch {
      return { inside: false, segments: [], short: false };
    }
  }
}
