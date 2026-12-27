<!--
Sync Impact Report
Version change: (template) → 1.0.0
Modified principles: none (initial adoption)
Added sections: Core Principles I–VII, Platform and Security Constraints, Development Workflow, Governance
Removed sections: none
Follow-up TODOs: none
-->

# Astro Constitution

## Core Principles

### I. Four Agents, One at a Time

The system has exactly four specialist agents: Planner, Developer, Tester and Deployer. Exactly one
agent executes at any moment. The orchestrator is a control system, never a fifth agent. Adding,
removing or running agents in parallel is a MAJOR amendment.

### II. Orchestrator Owns Control

The orchestrator alone schedules tasks, enforces dependencies, holds the single-agent lock, manages
approvals, checkpoints and logs activity. Every agent action MUST pass an orchestrator permission
check; an agent MUST NOT be able to bypass it. Runs MUST support pause, resume and stop, and MUST
survive the IDE window closing.

### III. User Approval for Risky Actions

Destructive, network, dependency and deploy actions MUST wait for explicit user approval, as do the
plan and release gates. Permission modes may relax only low-risk actions; they MUST NOT auto-approve
those four kinds. The Deployer prepares releases but never publishes without approval.

### IV. Local-First and Secret-Safe

Project data stays local by default, and cloud AI requests carry only the context they need. Claude
login credentials, tokens and keys MUST NOT appear in code, logs or requests to outside services;
they live in the OS keystore. Secrets MUST be redacted from prompts, stored runs and logs.

### V. Test-First for Orchestrator Logic (NON-NEGOTIABLE)

Orchestrator, permission and handoff logic is written test-first: a failing test, then the
smallest code that passes. Other code MUST have tests before a milestone is reported complete.
Nothing is claimed done without a passing run of typecheck, unit tests and the relevant e2e tests.

### VI. Validated Handoffs

Every transition between agents carries a handoff validated against a schema: completed work,
modified files, decisions, outstanding issues, test results, context and next recommended action.
An invalid handoff MUST fail the step, not be repaired silently.

### VII. Simplicity and Reuse

Prefer the smallest change that solves the problem. Reuse open-source components after checking
their licence. Agent runtimes sit behind an `AgentRuntime` interface (Claude Code primary, OpenCode
opt-in for small tasks). Unused options, wrappers and speculative abstractions are not added.

## Platform and Security Constraints

- Windows is the primary platform and macOS is required. Linux is out of scope for the first release.
- The app MUST be usable on a 16 GB RAM machine; memory budgets are asserted in tests.
- The editor is Monaco. The app is dark-only. The backend is a detached Node service reached by the
  renderer only through authenticated main-process IPC.
- Execution is sandboxed by default, with agent-specific permissions and project-level overrides.
- No git: this project does not use git, and tooling MUST NOT run git commands, initialise a
  repository, commit or push.
- Global tools are not installed without asking the user.

## Development Workflow

- Work proceeds by milestone M1–M13. Each milestone has tasks, acceptance criteria, automated tests,
  a completion report and user approval before the next begins.
- UI components come from Watermelon UI (shadcn registry) when it has one. The user's chosen React
  Bits components and VS Code-style layouts are the documented exceptions.
- Run prettier before finishing. Review generated registry or scaffold output before keeping it.
- Spec Kit drives features: specify, plan, tasks, then implement.

## Governance

This constitution supersedes other practices. Amendments are made through `/speckit-constitution`,
stating the reason and the version bump: MAJOR for removing or redefining a principle, MINOR for a
new principle or materially expanded guidance, PATCH for wording. Each plan and milestone report
MUST check compliance with these principles, and any deviation MUST be justified in writing and
approved by the user. Runtime guidance lives in `CLAUDE.md`.

**Version**: 1.0.0 | **Ratified**: 2026-12-27 | **Last Amended**: 2026-12-27
