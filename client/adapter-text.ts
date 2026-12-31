import { getBrowserHost, HostError, requestJson } from "./contracts";
import { MAX_BINARY_BYTES } from "./binary";
import { captureWriteOptions, type DataWriteOptions } from "./write-options";
import { reportError } from "./dom";
import type { AdapterAcknowledgement, AdapterStorageHooks } from "./adapter-storage";

export interface AdapterTextDocument extends AdapterAcknowledgement { content: string | null; hasBom: boolean; identity: string }
const bom = (bytes: Uint8Array): boolean => bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
const hidden = (path: string): boolean => path.split("/").some(part => part.startsWith("."));
function encode(text: unknown, path: string): Uint8Array<ArrayBuffer> {
  if (typeof text !== "string" || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(text)) { throw new Error("Adapter text must be a valid Unicode string."); }
  const bytes = new TextEncoder().encode(text); limit(path, bytes.length); return bytes;
}
function limit(path: string, size: number): void { if (hidden(path) && size > MAX_BINARY_BYTES) { throw new Error("Hidden adapter text supports at most 16 MiB including its BOM."); } }
function prefix(bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> { const result = new Uint8Array(bytes.length + 3); result.set([0xef,0xbb,0xbf]); result.set(bytes,3); return result; }
// Host documents use the ordinary logical-text convention. Only the public
// adapter boundary exposes every marker so callbacks and writes can keep exact bytes.
function raw(document: AdapterTextDocument): string { return (document.hasBom ? "\ufeff" : "") + document.content!; }
async function version(bytes: Uint8Array<ArrayBuffer>): Promise<string> { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(byte => byte.toString(16).padStart(2,"0")).join(""); }

/** Checked text transport keeps visible text size behavior separate from bounded binary/hidden I/O. */
export class AdapterTextStorage {
  constructor(private readonly hooks: AdapterStorageHooks) {}
  private owner(): { root: string; current(): void } {
    const captured = this.hooks.current(); if (!captured.root) { throw new Error("Open a vault before accessing adapter files."); }
    return { root: captured.root, current: () => { const current = this.hooks.current(); if (current.root !== captured.root || current.owner !== captured.owner) { throw new Error("The selected vault changed during the adapter operation."); } } };
  }
  private validate(document: AdapterTextDocument, root: string, path: string, inspect: boolean): void {
    if (!document || document.root !== root || document.file?.path !== path || !/^[a-f0-9]{64}$/.test(document.version)
      || typeof document.identity !== "string" || !document.identity || document.identity.length > 256 || typeof document.hasBom !== "boolean"
      || !Number.isSafeInteger(document.file.stat.size) || document.file.stat.size < 0 || (inspect ? document.content !== null : typeof document.content !== "string")) { throw new Error("The host returned an invalid adapter text acknowledgement."); }
    limit(path, document.file.stat.size);
  }
  private async readAt(root: string, path: string, current: () => void, inspect = false): Promise<AdapterTextDocument> {
    const document = await requestJson<AdapterTextDocument>("/api/adapter/text?" + new URLSearchParams({ root, path, inspect: String(inspect) })); current(); this.validate(document,root,path,inspect);
    if (!inspect) { let bytes = encode(document.content,path); if (document.hasBom) { bytes = prefix(bytes); } limit(path,bytes.length); if (bytes.length !== document.file.stat.size || await version(bytes) !== document.version) { throw new Error("The adapter text does not match its stored byte version."); } current(); }
    return document;
  }
  async read(path: string): Promise<string> { const owner=this.owner(); return raw(await this.readAt(owner.root,path,owner.current)); }
  private queue<T>(path: string, run: (root: string,current: () => void) => Promise<T>): Promise<T> {
    this.hooks.writable(path);const owner=this.owner(),guard=this.hooks.guard?.(path)??(()=>{});return this.hooks.queue(path,()=>{owner.current();guard();this.hooks.writable(path);return run(owner.root,()=>{owner.current();guard();this.hooks.writable(path);});});
  }
  private async optional(root: string,path: string,current: () => void,inspect=true): Promise<AdapterTextDocument|null> {
    try { return await this.readAt(root,path,current,inspect); } catch(error) { current(); if(error instanceof HostError && error.status===404)return null;throw error; }
  }
  private async save(root: string,path: string,content: string,before: AdapterTextDocument|null,options: DataWriteOptions|undefined,current: () => void): Promise<void> {
    const bytes=encode(content,path),expected=await version(bytes);current();
    let document: AdapterTextDocument;
    try { document=await requestJson<AdapterTextDocument>("/api/adapter/text",before?"PUT":"POST",{root,path,content,version:before?.version??null,identity:before?.identity??null,options}); }
    catch(error) { if(error instanceof HostError&&[400,403,404,409,413,422,428,501].includes(error.status))throw error;throw new Error("The adapter text write's outcome could not be confirmed. Inspect the file before retrying: "+path,{cause:error}); }
    try {
      current();this.validate(document,root,path,false);
      const logical=content.startsWith("\ufeff")?content.slice(1):content;
      if(document.version!==expected||document.file.stat.size!==bytes.length||document.content!==logical||document.hasBom!==bom(bytes))throw new Error("Saved adapter text did not match the requested bytes.");
      await this.hooks.changed(path,document,before===null);current();
    }catch(error){throw new Error("Adapter file bytes were saved, but their workspace or configuration update failed. Inspect the file before retrying: "+path,{cause:error});}
  }
  async write(path: string,content: string,options?: DataWriteOptions): Promise<void> {
    this.hooks.writable(path);options=captureWriteOptions(options,!getBrowserHost());encode(content,path);
    await this.queue(path,async(root,current)=>this.save(root,path,content,await this.optional(root,path,current),options,current));
  }
  async append(path: string,addition: string,options?: DataWriteOptions): Promise<void> {
    this.hooks.writable(path);options=captureWriteOptions(options,!getBrowserHost());encode(addition,path);
    await this.queue(path,async(root,current)=>{const before=await this.optional(root,path,current,false);if(before&&!addition&&!options)return;await this.save(root,path,(before?raw(before):"")+addition,before,options,current);});
  }
  async process(path: string,change: (content: string)=>string,options?: DataWriteOptions): Promise<string> {
    this.hooks.writable(path);options=captureWriteOptions(options,!getBrowserHost());if(typeof change!=="function")throw new Error("Adapter.process requires a synchronous text callback.");
    return this.queue(path,async(root,current)=>{const before=await this.readAt(root,path,current),original=raw(before),updated:unknown=change(original);
      if(typeof updated!=="string"){if(updated&&typeof updated==="object"&&"then"in updated&&typeof updated.then==="function")Promise.resolve(updated).catch(reportError);throw new Error("An adapter process callback must return text synchronously.");}
      current();if(updated!==original||options)await this.save(root,path,updated,before,options,current);return updated;
    });
  }
}
