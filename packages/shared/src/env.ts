/** The environment for child processes (agents, terminals, tests): no Astro internals, no Electron-as-node switch. */
export function childEnv(source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(source).filter(([k]) => k !== 'ELECTRON_RUN_AS_NODE' && !k.startsWith('ASTRO_')),
  );
}
