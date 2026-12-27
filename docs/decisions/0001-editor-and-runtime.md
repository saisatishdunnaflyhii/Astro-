# 0001 Editor and agent runtime

- Editor: Monaco. Terminal: xterm.js with node-pty.
- Agents run behind an `AgentRuntime` interface. Claude Code (Agent SDK, the user's own login) is primary; OpenCode for small tasks is planned and opt-in.
- The SDK's `allowedTools` auto-approves tools and skips `canUseTool`, so the runtime uses `tools` and every call goes through the orchestrator.
