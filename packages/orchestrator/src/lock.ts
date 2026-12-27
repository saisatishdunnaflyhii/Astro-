/** One agent at a time: acquire() resolves with a release function when it is this caller's turn. */
export class AgentLock {
  private tail: Promise<void> = Promise.resolve();
  private held = false;

  get holder(): boolean {
    return this.held;
  }

  acquire(): Promise<() => void> {
    let release!: () => void;
    const turn = new Promise<void>((resolve) => (release = resolve));
    const ready = this.tail.then(() => {
      this.held = true;
      return () => {
        this.held = false;
        release();
      };
    });
    this.tail = turn;
    return ready;
  }
}
