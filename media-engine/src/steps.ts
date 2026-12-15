/**
 * How long each stage of one build took, for the admin page «Сборки» (Mi 2026-12-15: a build took 10 minutes
 * instead of 2 and there was nothing to look at). Each `mark` closes the stage that ran since the previous one.
 */
export type StepTimes = [name: string, ms: number][];

export class Steps {
  readonly list: StepTimes = [];
  private last = Date.now();
  /** Time spent inside wrapped functions, counted apart (e.g. the narrator inside the recitation). */
  private aside = new Map<string, number>();

  /** Closes the stage that ran since the previous mark. Time counted aside is shown as its own line first. */
  mark(name: string): void {
    const now = Date.now();
    let ms = now - this.last;
    for (const [n, a] of this.aside) {
      this.list.push([n, a]);
      ms -= a;
    }
    this.aside.clear();
    this.list.push([name, Math.max(0, ms)]);
    this.last = now;
  }

  /** The same function, with the time spent in it counted under `name` within the current stage. */
  /** Calls running at once are counted by wall time, not added up. */
  timed<A extends unknown[], R>(name: string, f: (...a: A) => Promise<R>): (...a: A) => Promise<R> {
    let active = 0;
    let since = 0;
    return async (...a: A) => {
      if (active++ === 0) since = Date.now();
      try {
        return await f(...a);
      } finally {
        if (--active === 0) this.aside.set(name, (this.aside.get(name) ?? 0) + Date.now() - since);
      }
    };
  }
}
