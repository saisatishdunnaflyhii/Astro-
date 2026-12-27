import { z } from 'zod';

export const testResultsSchema = z.object({
  passed: z.number().int().min(0),
  failed: z.number().int().min(0),
  summary: z.string().default(''),
  defects: z.array(z.string()).default([]),
});

/** What an agent passes on when its step ends. */
export const handoffSchema = z.object({
  completedWork: z.string().min(1),
  modifiedFiles: z.array(z.string()).default([]),
  decisions: z.array(z.string()).default([]),
  outstandingIssues: z.array(z.string()).default([]),
  testResults: testResultsSchema.optional(),
  context: z.string().default(''),
  nextAction: z.string().min(1),
});

export type Handoff = z.infer<typeof handoffSchema>;
export type TestResults = z.infer<typeof testResultsSchema>;
