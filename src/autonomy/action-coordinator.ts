export class BotActionCoordinator {
  private tail: Promise<void> = Promise.resolve();
  private queued = 0;
  get pendingActions(): number { return this.queued; }
  async runExclusive<T>(_label: string, operation: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const previous = this.tail;
    this.tail = new Promise<void>(resolve => { release = resolve; });
    this.queued += 1;
    await previous;
    try { return await operation(); }
    finally { this.queued -= 1; release(); }
  }
}
