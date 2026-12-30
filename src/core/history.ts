/** Undo and redo over states that are kept as text. */
export class History<T> {
  private past: string[] = [];
  private future: string[] = [];
  private present: string;
  private readonly limit: number;

  constructor(start: T, limit = 100) {
    this.present = JSON.stringify(start);
    this.limit = limit;
  }

  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }

  /** Remembers a new state. A state equal to the present one is not a step. */
  push(state: T): void {
    const text = JSON.stringify(state);
    if (text === this.present) return;
    this.past.push(this.present);
    if (this.past.length > this.limit) this.past.shift();
    this.present = text;
    this.future = [];
  }

  undo(): T | undefined {
    const text = this.past.pop();
    if (text === undefined) return;
    this.future.push(this.present);
    this.present = text;
    return JSON.parse(text) as T;
  }

  redo(): T | undefined {
    const text = this.future.pop();
    if (text === undefined) return;
    this.past.push(this.present);
    this.present = text;
    return JSON.parse(text) as T;
  }
}
