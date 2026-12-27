import type { Executor, ExecutorContext } from '@astro/orchestrator';
import { AGENT_IDS, type AgentId } from '@astro/shared';
import { extractHandoff } from './parse';
import { SYSTEM } from './prompts';
import type { AgentRuntime } from './runtime';

const READ_ONLY = ['Read', 'Glob', 'Grep'];
const TOOLS: Record<AgentId, string[]> = {
  planner: [...READ_ONLY, 'AskUserQuestion', 'Write', 'Edit'],
  developer: [...READ_ONLY, 'AskUserQuestion', 'Write', 'Edit', 'Bash'],
  tester: [...READ_ONLY, 'AskUserQuestion', 'Write', 'Edit', 'Bash'],
  deployer: [...READ_ONLY, 'AskUserQuestion', 'Write', 'Edit', 'Bash'],
};

function buildPrompt(ctx: ExecutorContext): string {
  const parts = [`Project brief: ${ctx.run.brief}`];
  if (ctx.task) parts.push(`Your task (${ctx.task.id}): ${ctx.task.title}`);
  if (ctx.run.tasks.length > 0)
    parts.push(`Plan:\n${ctx.run.tasks.map((t) => `- ${t.id}: ${t.title}`).join('\n')}`);
  if (ctx.run.handoffs.length > 0)
    parts.push(
      `Work so far:\n${ctx.run.handoffs.map((h) => `- ${h.agent}: ${h.handoff.completedWork}`).join('\n')}`,
    );
  if (ctx.feedback) parts.push(`Feedback to address: ${ctx.feedback}`);
  return parts.join('\n\n');
}

export function createExecutors(runtime: AgentRuntime): Record<AgentId, Executor> {
  const make =
    (agent: AgentId): Executor =>
    async (ctx) => {
      const text = await runtime.run({
        cwd: ctx.run.projectRoot,
        system: SYSTEM[agent],
        prompt: buildPrompt(ctx),
        tools: TOOLS[agent],
        signal: ctx.signal,
        canUseTool: (tool, input) => ctx.requestPermission({ agent, tool, input }),
        askUser: ctx.askUser,
        say: ctx.say,
      });
      return extractHandoff(text);
    };
  return Object.fromEntries(AGENT_IDS.map((a) => [a, make(a)])) as Record<AgentId, Executor>;
}
