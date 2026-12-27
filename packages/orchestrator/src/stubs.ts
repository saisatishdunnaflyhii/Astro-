import type { AgentId } from '@astro/shared';
import type { Executor } from './orchestrator';

const done = (completedWork: string, extra: object = {}) => ({
  completedWork,
  nextAction: 'continue',
  ...extra,
});

/** Fake agents for tests and demos: no model, no files, instant answers. */
export function stubExecutors(
  options: { delayMs?: number; ask?: string; question?: string } = {},
): Record<AgentId, Executor> {
  const pause = () => new Promise((r) => setTimeout(r, options.delayMs ?? 0));
  return {
    planner: async (ctx) => {
      ctx.say('Reading the brief and sketching a plan.');
      await pause();
      return done(`Planned: ${ctx.run.brief}`, {
        tasks: [
          { id: 't1', title: 'Set up the project', agent: 'developer', dependsOn: [] },
          {
            id: 't2',
            title: `Build: ${ctx.run.brief.slice(0, 60)}`,
            agent: 'developer',
            dependsOn: ['t1'],
          },
        ],
      });
    },
    developer: async (ctx) => {
      ctx.say(ctx.task ? `Working on: ${ctx.task.title}` : 'Looking at the reported defects.');
      await pause();
      if (options.ask && ctx.task?.id === 't1') {
        const verdict = await ctx.requestPermission({
          agent: 'developer',
          tool: 'Bash',
          input: { command: options.ask },
        });
        return done(verdict === 'allow' ? 'Ran the command' : 'The command was denied');
      }
      if (options.question && ctx.task?.id === 't1') {
        const answer = await ctx.askUser(options.question, ['Option A', 'Option B']);
        return done(answer ? `You chose ${answer}` : 'The question was skipped');
      }
      return done(ctx.task ? `Built ${ctx.task.title}` : 'Fixed the defects');
    },
    tester: async (ctx) => {
      ctx.say('Running the tests.');
      await pause();
      return done('All tests pass', {
        testResults: { passed: 4, failed: 0, summary: 'ok', defects: [] },
      });
    },
    deployer: async (ctx) => {
      ctx.say('Putting the release together.');
      await pause();
      return done('Release prepared');
    },
  };
}
