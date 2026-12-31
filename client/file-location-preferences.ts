import type { VaultConfigurationDocument } from "./contracts";
import { attachmentPath, recordingFolder } from "./audio-paths";
import { validateIgnoreFilters } from "./user-ignore";

export const DEFAULT_ATTACHMENT_FOLDER = "Attachments";
export const FILE_LOCATION_OPTIONS = Object.freeze({ root: "Vault folder", current: "Same folder as current file", subfolder: "In subfolder under current folder", folder: "In the folder specified below" });
export const NOTE_LOCATION_OPTIONS = Object.freeze({ root: FILE_LOCATION_OPTIONS.root, current: FILE_LOCATION_OPTIONS.current, folder: FILE_LOCATION_OPTIONS.folder });
export const OPEN_BEHAVIOR_OPTIONS = Object.freeze({ "": "Last opened", new: "New note", file: "Specific file", daily: "Daily note" });
export type OpeningBehaviorDraft = { action: keyof typeof OPEN_BEHAVIOR_OPTIONS | "unsupported"; path: string };
export const FILE_PREFERENCE_DEFAULTS: Readonly<Record<string, unknown>> = Object.freeze({ openBehavior: "", newFileLocation: "root", newFileFolderPath: "/", newLinkFormat: "shortest", alwaysUpdateLinks: false, useMarkdownLinks: false, attachmentFolderPath: "/", showUnsupportedFiles: false, promptDelete: true, deleteUnlinkedAttachments: "ask", trashOption: "system", userIgnoreFilters: null, uriCallbacks: false });
export type AttachmentLocation = keyof typeof FILE_LOCATION_OPTIONS | "unsupported";
export type AttachmentLocationDraft = { location: AttachmentLocation; folder: string; subfolder: string };

/** The two opening controls share one canonical string; reading never repairs it. */
export function openingBehaviorDraft(value: unknown): OpeningBehaviorDraft {
  if (value === undefined) { return { action: "", path: "" }; }
  if (typeof value !== "string") { return { action: "unsupported", path: "" }; }
  if (value.startsWith("file:")) { return { action: "file", path: value.slice(5) }; }
  return { action: value !== "file" && Object.hasOwn(OPEN_BEHAVIOR_OPTIONS, value) ? value as OpeningBehaviorDraft["action"] : "unsupported", path: "" };
}

/** Reading a legacy value only prepares controls; it never normalizes saved bytes. */
export function attachmentLocationDraft(value: unknown): AttachmentLocationDraft {
  const draft: AttachmentLocationDraft = { location: "root", folder: "", subfolder: "" };
  if (value === undefined || value === "/") { return draft; }
  if (typeof value !== "string") { return { ...draft, location: "unsupported" }; }
  if (value === "." || value === "./") { return { ...draft, location: "current" }; }
  if (value.startsWith("./")) {
    const subfolder = value.slice(2);
    return { ...draft, location: "subfolder", subfolder: subfolder === DEFAULT_ATTACHMENT_FOLDER ? "" : subfolder };
  }
  return { ...draft, location: "folder", folder: value === DEFAULT_ATTACHMENT_FOLDER ? "" : value };
}

export function attachmentLocationPath(draft: AttachmentLocationDraft): string {
  switch (draft.location) {
    case "root": return "/";
    case "current": return "./";
    case "folder": { const path = draft.folder || DEFAULT_ATTACHMENT_FOLDER; validateFileSetting("attachmentFolderPath", path); return path; }
    case "subfolder": { const path = "./" + (draft.subfolder || DEFAULT_ATTACHMENT_FOLDER); validateFileSetting("attachmentFolderPath", path); return path; }
    default: throw new Error("Choose a supported attachment location.");
  }
}

export function validateFileSetting(key: string, value: unknown): void {
  if (key === "userIgnoreFilters") {
    validateIgnoreFilters(value);
  } else if (key === "openBehavior") {
    if (typeof value !== "string" || !(value === "" || value === "new" || value === "daily" || value.startsWith("file:"))) { throw new Error("Choose a supported default file to open."); }
  } else if (key === "newFileLocation") {
    if (typeof value !== "string" || !Object.hasOwn(NOTE_LOCATION_OPTIONS, value)) { throw new Error("Choose a location for new notes."); }
  } else if (key === "newLinkFormat") {
    if (typeof value !== "string" || !["shortest", "relative", "absolute"].includes(value)) { throw new Error("Choose shortest, relative or absolute link paths."); }
  } else if (key === "trashOption") {
    if (typeof value !== "string" || !["system", "local", "none"].includes(value)) { throw new Error("Choose system trash, vault trash or permanent deletion for deleted files."); }
  } else if (key === "deleteUnlinkedAttachments") {
    if (typeof value !== "string" || !["ask", "always", "never"].includes(value)) { throw new Error("Choose whether to ask, always or never delete unlinked attachments."); }
  } else if (key === "promptDelete") {
    if (typeof value !== "boolean") { throw new Error("The deletion confirmation preference must be Boolean."); }
  } else if (key === "useMarkdownLinks" || key === "alwaysUpdateLinks" || key === "showUnsupportedFiles" || key === "uriCallbacks") {
    if (typeof value !== "boolean") { throw new Error("The link preference must be Boolean."); }
  } else if (key === "newFileFolderPath") {
    if (typeof value !== "string") { throw new Error("The new-note folder must be a vault path."); }
    if (value !== "/" && value !== "") { attachmentPath(value); }
  } else if (key === "attachmentFolderPath") {
    if (typeof value !== "string") { throw new Error("The attachment folder must be a vault path."); }
    recordingFolder(value, "Folder/Note.md");
  } else { throw new Error("This Files and links setting is not supported: " + key); }
}

/** One owned page's drafts and acknowledged configuration queue. */
export class FileLocationPreferences {
  attachment: AttachmentLocationDraft;
  private opening: OpeningBehaviorDraft;
  private readonly values: Record<string, unknown>;
  private noteFolder: unknown;
  private writes: Promise<void> = Promise.resolve();
  private pending = 0;
  private readonly revisions = new Map<string, number>();
  private readonly failures = new Map<string, { key: string; revision: number; error: unknown }>();
  constructor(public document: VaultConfigurationDocument, private readonly host: {
    current(): boolean;
    write(previous: VaultConfigurationDocument, data: Record<string, unknown>): Promise<VaultConfigurationDocument>;
    changed(): void;
  }) {
    this.values = { ...FILE_PREFERENCE_DEFAULTS, ...document.data };
    if (Array.isArray(this.values.userIgnoreFilters)) { this.values.userIgnoreFilters = structuredClone(this.values.userIgnoreFilters); }
    this.noteFolder = this.values.newFileFolderPath === "/" ? "" : this.values.newFileFolderPath;
    this.attachment = attachmentLocationDraft(this.values.attachmentFolderPath);
    this.opening = openingBehaviorDraft(this.values.openBehavior);
  }
  get busy(): boolean { return this.pending > 0; }
  get failed(): boolean { return this.failures.size > 0; }
  get(key: string): unknown {
    if (key === "defaultOpenAction") { return this.opening.action; }
    if (key === "defaultOpenFilePath") { return this.opening.path; }
    if (key === "attachmentLocation") { return this.attachment.location; }
    if (key === "attachmentFolder") { return this.attachment.folder; }
    if (key === "attachmentSubfolder") { return this.attachment.subfolder; }
    if (key === "useWikiLinks") { return !this.values.useMarkdownLinks; }
    if (key === "newFileFolderPath") { return this.noteFolder; }
    return key === "userIgnoreFilters" ? structuredClone(this.values[key]) : this.values[key];
  }
  private group(key: string): string {
    return ["defaultOpenAction", "defaultOpenFilePath"].includes(key) ? "openBehavior" : ["attachmentLocation", "attachmentFolder", "attachmentSubfolder"].includes(key) ? "attachmentFolderPath" : key === "useWikiLinks" ? "useMarkdownLinks" : key;
  }
  error(key: string): unknown {
    const failure = this.failures.get(this.group(key));
    return failure?.key === key ? failure.error : undefined;
  }
  hasFailure(key: string): boolean { return this.failures.has(this.group(key)); }
  set(key: string, value: unknown, current: () => boolean = () => true): Promise<void> {
    if (!Object.hasOwn(FILE_PREFERENCE_DEFAULTS, key) && !["defaultOpenAction", "defaultOpenFilePath", "attachmentLocation", "attachmentFolder", "attachmentSubfolder", "useWikiLinks"].includes(key)) { return Promise.reject(new Error("This Files and links setting is not supported: " + key)); }
    if (!this.host.current() || !current()) { return Promise.reject(new Error("These Files and links controls belong to an inactive page or vault.")); }
    const group = this.group(key), revision = (this.revisions.get(group) ?? 0) + 1;
    this.revisions.set(group, revision);
    let target: string, encoded: unknown;
    try {
      target = group; encoded = value;
      if (key === "defaultOpenAction") {
        if (typeof value !== "string" || !Object.hasOwn(OPEN_BEHAVIOR_OPTIONS, value)) { throw new Error("Choose a supported default file to open."); }
        this.opening = { ...this.opening, action: value as OpeningBehaviorDraft["action"] };
        encoded = value === "file" ? "file:" + this.opening.path : value;
      } else if (key === "defaultOpenFilePath") {
        if (typeof value !== "string") { throw new Error("The default file path must be text."); }
        if (this.opening.action !== "file") { throw new Error("Choose Specific file before changing its path."); }
        this.opening = { ...this.opening, path: value }; encoded = "file:" + value;
      } else if (key === "attachmentLocation") {
        if (typeof value !== "string" || !Object.hasOwn(FILE_LOCATION_OPTIONS, value)) { throw new Error("Choose a supported attachment location."); }
        this.attachment = { ...this.attachment, location: value as AttachmentLocation };
        encoded = attachmentLocationPath(this.attachment);
      } else if (key === "attachmentFolder" || key === "attachmentSubfolder") {
        if (typeof value !== "string") { throw new Error("The attachment folder must be text."); }
        const property = key === "attachmentFolder" ? "folder" : "subfolder";
        this.attachment = { ...this.attachment, [property]: value };
        if (this.attachment.location !== (property === "folder" ? "folder" : "subfolder")) { throw new Error("Choose this attachment location before changing its folder."); }
        encoded = attachmentLocationPath(this.attachment);
      } else if (key === "useWikiLinks") {
        if (typeof value !== "boolean") { throw new Error("The Wikilinks preference must be Boolean."); }
        encoded = !value;
      }
      validateFileSetting(target, encoded);
      // The queue owns the accepted intent even if its caller edits a supplied list.
      encoded = structuredClone(encoded);
      if (key === "attachmentFolderPath") { this.attachment = attachmentLocationDraft(encoded); }
      if (key === "openBehavior") { this.opening = openingBehaviorDraft(encoded); }
      if (key === "newFileFolderPath") { this.noteFolder = encoded; }
      this.values[target] = encoded;
    } catch (error) {
      this.failures.set(group, { key, revision, error }); this.host.changed();
      return Promise.reject(error);
    }
    this.pending++; this.host.changed();
    const save = async (): Promise<void> => {
      if (!this.host.current() || !current()) { throw new Error("These Files and links controls belong to an inactive page or vault."); }
      this.document = await this.host.write(this.document, { ...this.document.data, [target]: encoded });
    };
    const operation = this.writes.then(save, save);
    this.writes = operation;
    return operation.then(() => {
      if (this.revisions.get(group) === revision) { this.failures.delete(group); }
    }, error => {
      if (this.host.current() && current() && this.revisions.get(group) === revision) { this.failures.set(group, { key, revision, error }); }
      throw error;
    }).finally(() => { this.pending--; if (this.host.current()) { this.host.changed(); } });
  }
  async settled(): Promise<void> {
    let tail: Promise<void>;
    do { tail = this.writes; await Promise.allSettled([tail]); } while (tail !== this.writes);
  }
  async whenIdle(): Promise<void> {
    await this.settled();
    if (this.host.current() && this.failures.size) { throw this.failures.values().next().value!.error; }
  }
}
