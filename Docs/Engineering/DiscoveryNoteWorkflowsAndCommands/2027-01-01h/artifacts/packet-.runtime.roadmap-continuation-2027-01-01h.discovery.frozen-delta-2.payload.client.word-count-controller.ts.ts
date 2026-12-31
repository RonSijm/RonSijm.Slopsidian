import type { App } from "./app";
import { Events } from "./events";
import { countWords } from "./markdown";

export interface WordCountSnapshot { readonly words: number; readonly characters: number; readonly selection: boolean; readonly path: string }

/** Count observations only: no editor, selection, file or configuration writes. */
export class WordCountController extends Events {
  readonly id = "word-count";
  private text: string | null = null;
  private snapshot: WordCountSnapshot = Object.freeze({ words: 0, characters: 0, selection: false, path: "" });
  constructor(readonly app: App) { super(); }
  get options(): Record<string, unknown> { return this.app.core.state(this.id).settings; }
  get wordCount(): number { return this.snapshot.words; }
  get charCount(): number { return this.snapshot.characters; }
  getCounts(): WordCountSnapshot { return { ...this.snapshot }; }

  updateCount(text: string, selection = false, path = ""): WordCountSnapshot {
    if (typeof text !== "string" || typeof selection !== "boolean" || typeof path !== "string") { throw new Error("Word counts require literal text and a typed selection/file context."); }
    const words = text === this.text ? this.snapshot.words : countWords(text), characters = text.length;
    this.text = text;
    if (words !== this.snapshot.words || characters !== this.snapshot.characters || selection !== this.snapshot.selection || path !== this.snapshot.path) {
      this.snapshot = Object.freeze({ words, characters, selection, path }); this.trigger("changed", this.getCounts());
    }
    return this.getCounts();
  }
  reset(): void { this.text = null; this.updateCount(""); }
}
