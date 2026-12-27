export interface RuntimeRequest {
  cwd: string;
  system: string;
  prompt: string;
  /** The built-in tools the model may see. They are not auto-approved: every call still goes to canUseTool. */
  tools: string[];
  signal: AbortSignal;
  /** Asked before every tool call; the orchestrator decides. */
  canUseTool(tool: string, input: Record<string, unknown>): Promise<'allow' | 'deny'>;
  /** Puts a question to the user; null means they skipped it. */
  askUser(question: string, options: string[]): Promise<string | null>;
  /** Shows the user a short note from the agent while it works. */
  say?(text: string): void;
}

/** Runs one agent step and returns the model's final text. */
export interface AgentRuntime {
  run(request: RuntimeRequest): Promise<string>;
}
