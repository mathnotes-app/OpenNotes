/**
 * What the export is doing. Services report a stage; the progress panel shows
 * it in the user's language (services stay free of UI strings so they can be
 * tested under plain Node).
 */
export type ExportStage =
  | 'saving'
  | 'reading'
  | 'checking'
  | 'preparingMarked'
  | 'copyingOriginal'
  | 'writingFull'
  | 'addingNotes'
  | 'renderingPdf'
  | 'preparingPages'
  | 'preparingAnnotations'
  | 'rendering'
  | 'combining'
  | 'sharing';

export type ExportStep = {
  stage: ExportStage;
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
  step: ExportStep = { stage: 'saving' };
  cancelled = false;

  readonly pages: number;
  constructor(pages: number) { this.pages = pages; }

  update(step: ExportStep) {
    if (this.cancelled) throw new Error('Export cancelled');
    if (step.stage !== this.step.stage || step.done !== this.step.done) this.changed = Date.now();
    this.step = step;
  }

  writing(stage: ExportStage, total?: number) {
    const nativeID = String(++nextID);
    this.update({ stage, total, nativeID });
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
