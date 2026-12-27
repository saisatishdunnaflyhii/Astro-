# Astro — AI Development IDE

Electron + React + TypeScript desktop IDE. A central orchestrator (not an agent) runs four specialist agents one at a time: Planner, Developer, Tester, Deployer. Blueprint: see the pasted "AI Development IDE — Technical Blueprint v0.1" (milestones M1–M13).

## Layout

npm workspaces (pnpm not installed; do not install globally without asking).

- `apps/desktop` Electron + React; `apps/backend` detached Node service (REST + WS)
- `packages/{orchestrator,agents,ai-gateway,tools,storage,shared}`
- `docs/decisions/` one decision record per blueprint §15 item

## Commands

- `npm run typecheck` · `npm test` (vitest) · `npm run format` / `format:check` (prettier)

## Rules

- Git: the project was git-free until the user asked (2026-12-27) to push to `main` of github.com/saisatishdunnaflyhii/Astro- (public). Only commit or push when the user asks. Commit with the repo-local GitHub noreply identity, never the user's real email; push with `git -c credential.helper= -c "credential.helper=!gh auth git-credential" push`. CI is `.github/workflows/ci.yml`; AWS deploy is `deploy.yml` (see `docs/deploy-aws.md`).
- Windows is primary, macOS required, Linux out of scope. Target 16 GB RAM.
- Exactly four agents; exactly one executes at a time. The orchestrator is never a fifth agent.
- Every agent action passes orchestrator permission checks; destructive, network, dependency and deploy actions need user approval.
- Editor is Monaco. Agent runtimes sit behind an `AgentRuntime` interface: Claude Code (Agent SDK, user's Pro login) primary, OpenCode for small tasks (opt-in).
- UI components: use Watermelon UI (shadcn registry `@watermelon` → https://registry.watermelon.sh/r/{name}.json; `npx shadcn@latest add @watermelon/<name>`; never `npm install watermelon-ui`). Exceptions the user chose: React Bits components (PromptBar, LatticeLoader, AgentGate, ThoughtLine, BranchedMenu) and a VS Code-style explorer/terminal header. After any `shadcn add`, review the diff and package.json.
- Never put the user's Claude login, tokens or keys in code, logs or requests to outside services. Use the OS keystore.
- Handoffs between agents use a validated schema (work, files, decisions, issues, tests, context, next action).
- Work proceeds by milestone; each ends with tasks, acceptance criteria, tests, report and user approval.

## UI and code quality

- Follow `docs/ui-rules.md` for every UI change (anti-AI-slop, WCAG 2.2 AA). Test UI with Playwright plus an axe scan.
- Run `aislop` (pinned devDependency) on changed code before finishing and fix what it finds.

## Spec Kit

Installed from github/spec-kit (v1.5.1) with the Claude integration: skills `/speckit-constitution`, `-specify`, `-clarify`, `-plan`, `-tasks`, `-analyze`, `-checklist`, `-implement`, `-converge` in `.claude/skills/`; templates and scripts in `.specify/`. The Spec Kit git extension is not installed; keep it that way.

## Implemented so far

Orchestrator with crash recovery (`restore()` on backend start; interrupted runs come back paused) and agent→user questions (`askUser`, approval kind `question`, Claude Code `AskUserQuestion` bridged in `packages/agents/src/claude.ts`; stub via `ASTRO_STUB_QUESTION`). Desktop: working File/Edit/View/Project/Agents/Help menus and Settings (`TopBar.tsx`, `AppMenus.tsx`, layout state in `lib/layout.tsx`), question panel, Monaco editor, terminal, e2e specs in `apps/desktop/e2e`. Vendored Watermelon code in `components/ui` is listed in `.aislopignore`. Also done: test runner tab, release tab (version bump, changelog, rollback; user-triggered, never deploys), secret redaction, child env filtering, backend idle shutdown, Windows NSIS packaging. Also: AI gateway package (fallback, retry, usage, OpenAI-compatible adapter; not yet wired into agents), API client tab, localhost preview tab, read-only SQLite database tab, on-demand dependency audit, Activity tab (permission and approval log), MCP server manager (.mcp.json; MCP/unknown tools always ask even in Auto), backend memory budget (status bar + test), update check (ASTRO_UPDATE_URL, https only, never installs), audit events for policy denials. OpenCode runtime exists but is read-only and not routed to any agent (docs/decisions/0004). Background jobs (`apps/backend/src/jobs.ts`: test runs and dependency audits start as jobs with an id, can be cancelled, persist in `<dataDir>/jobs.json`, one per kind per project; types in `packages/shared/src/jobs.ts`) and a Dashboard tab (`DashboardView.tsx`, backed by `GET /v1/dashboard`: runs, waiting approvals, jobs, backend memory; Pause/Stop/Cancel actions). Not done: macOS signing, in-app update install.

## Working style

- Smallest change that solves it. TDD for orchestrator logic. Verify before claiming done. Run prettier before finishing.
- The app is dark-only: neutral greys with an orange accent (`oklch(0.7 0.14 40)`).
