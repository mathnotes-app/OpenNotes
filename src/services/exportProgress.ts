export type ExportStep = {
  label: string;
  done?: number;
  total?: number;
  nativeID?: string;
  sharing?: boolean;
};

let nextID = 0;

// One instance per export, including in split view. The panel samples this
// independently so each page written doesn't re-render the entire canvas.
export class ExportProgress {
  readonly started = Date.now();
  changed = this.started;
  step: ExportStep = { label: 'Saving notebook' };
  cancelled = false;

  readonly pages: number;
  constructor(pages: number) { this.pages = pages; }

  update(step: ExportStep) {
    if (this.cancelled) throw new Error('Export cancelled');
    if (step.label !== this.step.label || step.done !== this.step.done) this.changed = Date.now();
    this.step = step;
  }

  writing(label: string, total?: number) {
    const nativeID = String(++nextID);
    this.update({ label, total, nativeID });
    return nativeID;
  }

  async poll(read: (id: string) => Promise<number>) {
    const current = this.step;
    if (!current.nativeID || this.cancelled) return;
    const done = await read(current.nativeID);
    if (this.cancelled || current !== this.step || done <= (current.done ?? 0) || !current.total || done > current.total) return;
    this.update({ ...current, done });
  }
}
