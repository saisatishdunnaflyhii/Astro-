/** The agent ends its reply with one fenced json block; the last block wins. */
export function extractHandoff(text: string): unknown {
  const blocks = [...text.matchAll(/```json\s*([\s\S]*?)```/g)];
  const last = blocks.at(-1)?.[1];
  if (last === undefined) throw new Error('the reply has no json block with the handoff');
  try {
    return JSON.parse(last);
  } catch {
    throw new Error('the handoff json block is not valid JSON');
  }
}
