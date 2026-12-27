# 0004 OpenCode runtime

`OpenCodeRuntime` (`packages/agents/src/opencode.ts`) runs `opencode run --format json` with the prompt on stdin.

OpenCode has no hook that asks the orchestrator before each tool call, so it cannot meet the rule that every agent action passes permission checks. The runtime therefore starts it with edit, shell and web access denied (`OPENCODE_CONFIG_CONTENT`) and passes no `ASTRO_*` variables. It is read-only: fit for summaries and reviews, not for the four agents, which write files or run commands. No agent is routed to it yet.

Unverified: the success-path event shape (`{"type":"text","part":{"text":…}}`) is assumed from the CLI's JSON output; this machine has no OpenCode provider key, so only the error path (401) was seen for real.
