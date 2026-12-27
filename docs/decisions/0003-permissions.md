# 0003 Permissions

Modes: Request Review (ask for every gated action) and Auto (low-risk allowed; network, dependency, destructive, deploy and unrecognised or MCP tools always ask). There is deliberately no mode that skips approvals. Agents may ask the user questions through the orchestrator.

## Known limits of the path checks

The checks in `packages/orchestrator/src/policy.ts` are heuristics for deciding when to ask the user. They are not a sandbox.

- Names are compared the way Windows does (case, trailing dots and spaces, `:stream` suffixes). Links, including dangling ones, are followed before the "inside the project" test. 8.3 short names (`GIT~1`) are refused for writes and asked for reads on Windows.
- Glob and Grep file selectors that could expand to `..`, an absolute path or a dot-prefixed name (`.env`, `.*`, `{..,x}`) ask first.
- Not covered: a Grep with no `glob` searches the whole project, including `.env` contents, and is allowed. Closing that needs the search tool itself to exclude env files. The OS sandbox is the boundary for anything the heuristics miss.
