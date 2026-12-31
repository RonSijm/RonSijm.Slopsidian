import type { App } from "./app";
import { getBrowserHost } from "./contracts";
import { activeDoc } from "./realm";
import { FileSystemAdapter, TFile } from "./vault";
import { reportError } from "./dom";

export interface UriCallbackHost {
  open(url: string): void | Promise<void>;
  copy(text: string): void | Promise<void>;
  error(error: unknown): void;
}

/** Preserve the original query append/encoding contract, including existing query and fragment bytes. */
export function appendUriCallbackQuery(url: string, values: Readonly<Record<string, string>>): string {
  return url + (url.includes("?") ? "&" : "?") + Object.entries(values).filter(([, value]) => value).map(([key, value]) => encodeURIComponent(key) + "=" + encodeURIComponent(value)).join("&");
}

function callbackDestination(value: string): string {
  if (/[\x00-\x1f\x7f]/.test(value)) { throw new Error("A URI callback cannot contain control characters."); }
  const url = new URL(value);
  // Callbacks go to another application or a web endpoint, never to a renderer document or local file.
  if (["file:", "javascript:", "data:", "about:", "blob:", "vbscript:"].includes(url.protocol.toLowerCase())) { throw new Error("This URI callback cannot open a local file or renderer document."); }
  return value;
}

const defaultHost: UriCallbackHost = {
  open: async url => {
    if (!getBrowserHost() && typeof require === "function") { await require("electron").shell.openExternal(url); }
    else { activeDoc().defaultView!.open(url, "_blank", "noopener,noreferrer"); }
  },
  copy: async text => { const clipboard = activeDoc().defaultView?.navigator.clipboard; if (!clipboard) { throw new Error("The active window's clipboard is unavailable."); } await clipboard.writeText(text); },
  error: reportError,
};

/** The built-in hook and workspace helper share the current vault's explicitly enabled callback policy. */
export class UriCallbacks {
  private readonly pending = new Set<Promise<void>>();
  private readonly failures: unknown[] = [];
  constructor(private readonly app: App, private readonly host: UriCallbackHost = defaultHost) {}

  private owner(file: TFile | null): () => boolean {
    const app = this.app, vault = app.vault, root = vault.rootPath, adapter = vault.adapter, epoch = vault.getAdapterOwner(), configDir = vault.configDir, workspace = app.workspace, path = file?.path;
    const configuration = app.configuration, configurationOwner = configuration.getOwner();
    return () => !!root && app.configuration === configuration && configuration.getOwner() === configurationOwner && app.vault === vault && vault.rootPath === root && vault.adapter === adapter && vault.getAdapterOwner() === epoch && vault.configDir === configDir && app.workspace === workspace && !app.changingVault
      && vault.getConfig("uriCallbacks") === true && (!file || file.vault === vault && file.path === path && vault.getFileByPath(path!) === file);
  }
  private send(url: string, current: () => boolean): void {
    const operation = Promise.resolve().then(async () => {
      if (!current()) { throw new Error("The URI callback belongs to an inactive vault, file or callback preference."); }
      await this.host.open(callbackDestination(url));
    });
    this.pending.add(operation);
    void operation.catch(error => { this.failures.push(error); this.host.error(error); }).finally(() => this.pending.delete(operation));
  }

  /** Synchronous native-shaped Boolean result; whenIdle drains the owned external acknowledgement. */
  handleXCallback(parameters: Readonly<Record<string, string>>, file: TFile): boolean {
    if (this.app.vault.getConfig("uriCallbacks") !== true) { return false; }
    if (!Object.hasOwn(parameters, "x-success")) { return false; }
    const current = this.owner(file);
    if (!current()) { throw new Error("Choose a current vault file before returning its URI callback."); }
    const fields: Record<string, string> = { name: file.basename, url: this.app.getObsidianUrl(file) };
    if (this.app.vault.adapter instanceof FileSystemAdapter) { fields.file = this.app.vault.adapter.getFilePath(file.path); }
    this.send(appendUriCallbackQuery(parameters["x-success"], fields), current);
    return true;
  }

  install(): void {
    if (!this.app.vault.rootPath) { return; }
    const app = this.app, vault = app.vault, epoch = vault.getAdapterOwner(), root = vault.rootPath;
    const configuration = app.configuration, configurationOwner = configuration.getOwner();
    const owner = app.protocols.createOwner("workspace", () => app.configuration === configuration && configuration.getOwner() === configurationOwner && app.vault === vault && vault.rootPath === root && vault.getAdapterOwner() === epoch);
    owner.register("hook-get-address", async parameters => {
      if (vault.getConfig("uriCallbacks") !== true) { return; }
      const file = app.workspace.getActiveFile();
      if (file) {
        if (this.handleXCallback(parameters, file)) { await this.whenIdle(); }
        else {
          const current = this.owner(file), text = "[" + file.basename + "](" + app.getObsidianUrl(file) + ")";
          await Promise.resolve();
          if (!current()) { throw new Error("The current file changed before its address could be copied."); }
          await this.host.copy(text);
        }
      } else if (Object.hasOwn(parameters, "x-error")) {
        this.send(appendUriCallbackQuery(parameters["x-error"], { errorCode: "NotFound", errorMessage: "No file is open at the moment" }), this.owner(null));
        await this.whenIdle();
      }
    });
  }

  async whenIdle(): Promise<void> {
    while (this.pending.size) { await Promise.allSettled([...this.pending]); }
    if (this.failures.length) { const errors = this.failures.splice(0); throw new AggregateError(errors, "One or more URI callbacks could not be delivered."); }
  }
}
