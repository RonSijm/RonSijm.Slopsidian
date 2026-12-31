import { getBrowserHost, HostError, requestJson, type FileEntry } from "./contracts";
import { decodeBinary, encodeBinary, MAX_BINARY_BYTES } from "./binary";
import { captureWriteOptions, type DataWriteOptions } from "./write-options";
import { AdapterTextStorage } from "./adapter-text";

export interface AdapterAcknowledgement { root: string; file: FileEntry; version: string }
export interface AdapterFile extends AdapterAcknowledgement { base64: string; identity: string }
interface AdapterOwner { root: string | null; owner: object }
export interface AdapterStorageHooks {
  current(): AdapterOwner;
  writable(path: string): void;
  changed(path: string, document: AdapterAcknowledgement, created: boolean): Promise<void>;
  queue<T>(path: string, run: () => Promise<T>): Promise<T>;
  guard?(path: string): () => void;
}
function text(document: AdapterFile): string {
  try { return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(decodeBinary(document.base64)); }
  catch (error) { throw new Error("The adapter file is not valid UTF-8. Use readBinary for its original bytes: " + document.file.path, { cause: error }); }
}

/** Versioned path operations for files that need not have visible TFile objects. */
export class AdapterStorage {
  private readonly texts: AdapterTextStorage;
  constructor(private readonly hooks: AdapterStorageHooks) { this.texts = new AdapterTextStorage(hooks); }

  private owner(): { root: string; current(): void } {
    const captured = this.hooks.current();
    if (!captured.root) { throw new Error("Open a vault before accessing adapter files."); }
    return { root: captured.root, current: (): void => {
      const current = this.hooks.current();
      if (current.root !== captured.root || current.owner !== captured.owner) { throw new Error("The selected vault changed during the adapter operation."); }
    } };
  }

  private async readAt(root: string, path: string, current: () => void): Promise<AdapterFile> {
    const document = await requestJson<AdapterFile>("/api/adapter/file?" + new URLSearchParams({ root, path }));
    current();
    if (!document || document.root !== root || document.file?.path !== path || !/^[a-f0-9]{64}$/.test(document.version)
      || typeof document.identity !== "string" || !document.identity || document.identity.length > 256) { throw new Error("The host returned an invalid adapter file acknowledgement."); }
    const bytes = decodeBinary(document.base64);
    if (document.file.stat.size !== bytes.length) { throw new Error("The adapter file bytes do not match the host's metadata."); }
    return document;
  }

  private async optional(root: string, path: string, current: () => void): Promise<AdapterFile | null> {
    try { return await this.readAt(root, path, current); }
    catch (error) { current(); if (error instanceof HostError && error.status === 404) { return null; } throw error; }
  }

  async readText(path: string, legacy = false): Promise<string> { if (!legacy) { return this.texts.read(path); } const owner = this.owner(); return text(await this.readAt(owner.root, path, owner.current)); }
  async readBinary(path: string): Promise<ArrayBuffer> { const owner = this.owner(); return decodeBinary((await this.readAt(owner.root, path, owner.current)).base64).buffer; }

  private queue<T>(path: string, run: (root: string, current: () => void) => Promise<T>): Promise<T> {
    this.hooks.writable(path);
    const owner = this.owner();
    const guard = this.hooks.guard?.(path) ?? (() => {});
    const action = (): Promise<T> => { owner.current(); guard(); this.hooks.writable(path); return run(owner.root, () => { owner.current(); guard(); this.hooks.writable(path); }); };
    return this.hooks.queue(path, action);
  }

  private async save(root: string, path: string, bytes: Uint8Array<ArrayBuffer>, before: AdapterFile | null, options: DataWriteOptions | undefined, current: () => void): Promise<void> {
    const base64 = encodeBinary(bytes.buffer);
    current();
    const document = await requestJson<AdapterFile>("/api/adapter/file", before ? "PUT" : "POST", { root, path, base64, version: before?.version ?? null, identity: before?.identity ?? null, options });
    try {
      current();
      if (!document || document.root !== root || document.file?.path !== path || document.base64 !== base64
        || !/^[a-f0-9]{64}$/.test(document.version) || typeof document.identity !== "string" || !document.identity) { throw new Error("The saved adapter file acknowledgement did not match the requested bytes."); }
      await this.hooks.changed(path, document, before === null);
      current();
    } catch (error) {
      throw new Error("Adapter file bytes were saved, but their workspace or configuration update failed. Inspect the file before retrying: " + path, { cause: error });
    }
  }

  async writeText(path: string, data: string, options?: DataWriteOptions): Promise<void> {
    await this.texts.write(path, data, options);
  }

  async writeBinary(path: string, data: ArrayBuffer, options?: DataWriteOptions): Promise<void> {
    this.hooks.writable(path); options = captureWriteOptions(options, !getBrowserHost()); const bytes = decodeBinary(encodeBinary(data));
    await this.queue(path, async (root, current) => { const before = await this.optional(root, path, current); await this.save(root, path, bytes, before, options, current); });
  }

  async appendText(path: string, addition: string, options?: DataWriteOptions): Promise<void> {
    await this.texts.append(path, addition, options);
  }

  async appendBinary(path: string, addition: ArrayBuffer, options?: DataWriteOptions): Promise<void> {
    this.hooks.writable(path); options = captureWriteOptions(options, !getBrowserHost()); const captured = decodeBinary(encodeBinary(addition));
    await this.queue(path, async (root, current) => {
      const before = await this.optional(root, path, current);
      if (before && !captured.length && !options) { return; }
      const old = before ? decodeBinary(before.base64) : new Uint8Array(0);
      if (old.length + captured.length > MAX_BINARY_BYTES) { throw new Error("The appended adapter file exceeds 16 MiB; nothing was written."); }
      const bytes = new Uint8Array(old.length + captured.length); bytes.set(old); bytes.set(captured, old.length);
      await this.save(root, path, bytes, before, options, current);
    });
  }

  async process(path: string, change: (data: string) => string, options?: DataWriteOptions): Promise<string> {
    return this.texts.process(path, change, options);
  }
}
