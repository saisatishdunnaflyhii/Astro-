# Astro

A desktop IDE where an orchestrator runs four agents one at a time (Planner, Developer, Tester, Deployer). Every action they take goes through permission checks, and you approve plans, releases and anything risky.

## Run it

Needs Node 20+ and, for real agents, Claude Code installed and signed in (`claude` on PATH, or set `ASTRO_CLAUDE_PATH`).

```
npm install
npm run build -w @astro/backend
npm run dev -w @astro/desktop        # development
npm run package -w @astro/desktop    # Windows installer in release/ (unsigned)
```

Set `ASTRO_AGENT_MODE=stub` to use fake agents (no model, instant results).

## Check it

```
npm run typecheck
npm test                             # unit tests
npm run test:e2e -w @astro/desktop   # Playwright against the real app, with axe scans
npx aislop scan
```

## How it fits together

- `apps/desktop`: Electron + React renderer. It reaches the backend only through the main process.
- `apps/backend`: a detached Node service (REST + WebSocket). It outlives the window and stops itself after 30 minutes idle with no active run (`ASTRO_BACKEND_IDLE_MS`).
- Background jobs: test runs and dependency audits are jobs in the backend. They have an id, can be cancelled, survive a closed tab, and are listed (with agent runs) on the Dashboard tab. Jobs that were running when the backend stopped are marked failed on the next start.
- `packages/orchestrator`: phases, the single-agent lock, approvals, questions to the user, crash recovery.
- `packages/agents`: the Claude Code runtime and the four agents' prompts.
- `packages/tools`: file access, terminals, the test runner. `packages/storage`: runs and projects on disk. `packages/shared`: schemas, secret redaction, child environment.

## Safety

Agent tool calls go to the orchestrator first. Network, dependency, destructive, deploy and unrecognised (including MCP) tools always ask you. Secrets are redacted from the event log and test output, and child processes do not inherit `ASTRO_*` variables.

## Not done yet

AI gateway (provider fallback, usage tracking), OpenCode runtime, preview/API client/DB/MCP integrations (M10), release tooling beyond packaging (M11), macOS signing, and auto-update.
