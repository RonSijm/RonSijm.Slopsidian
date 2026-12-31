// Declared File System Access storage boundary shared by recovery unit tests.
export class Folder {
  kind = "directory"; children = new Map();
  constructor(name, audit = []) { this.name = name; this.audit = audit; }
  async isSameEntry(other) { return this === other; }
  async queryPermission() { return "granted"; }
  async requestPermission() { return "granted"; }
  async *entries() { this.audit.push(["read-directory", this.name]); yield* this.children; }
  async getDirectoryHandle(name, options = {}) { return this.child(name, "directory", options.create); }
  async getFileHandle(name, options = {}) { return this.child(name, "file", options.create); }
  child(name, kind, create) {
    this.audit.push([create ? "create-handle" : "read-handle", this.name, name]);
    let item = this.children.get(name);
    if (!item && create) { item = kind === "directory" ? new Folder(name, this.audit) : new DiskFile(name, this.audit); this.children.set(name, item); }
    if (!item) throw new DOMException("Missing " + name, "NotFoundError");
    if (item.kind !== kind) throw new DOMException("Wrong kind", "TypeMismatchError");
    return item;
  }
  async removeEntry(name, options = {}) {
    this.audit.push(["remove", this.name, name]); const item = this.children.get(name);
    if (!item) throw new DOMException("Missing", "NotFoundError");
    if (item.kind === "directory" && item.children.size && !options.recursive) throw new DOMException("Not empty", "InvalidModificationError");
    this.children.delete(name);
  }
}
export class DiskFile {
  kind = "file"; bytes = new Uint8Array(); modified = 1;
  constructor(name, audit = []) { this.name = name; this.audit = audit; }
  async isSameEntry(other) { return this === other; }
  set(bytes) { this.bytes = typeof bytes === "string" ? new TextEncoder().encode(bytes) : new Uint8Array(bytes); this.modified++; }
  async getFile() { this.audit.push(["read-file", this.name]); return new File([this.bytes], this.name, { lastModified: this.modified }); }
  async createWritable() { this.audit.push(["write", this.name]); let bytes; return { write: async value => { bytes = new Uint8Array(value); }, close: async () => this.set(bytes), abort: async () => {} }; }
}
export const lookup = (folder, path) => path.split("/").reduce((parent, name) => parent?.children.get(name), folder) ?? null;
export async function put(folder, path, bytes) {
  const parts = path.split("/");
  for (const part of parts.slice(0, -1)) folder = await folder.getDirectoryHandle(part, { create: true });
  const file = await folder.getFileHandle(parts.at(-1), { create: true }); file.set(bytes); return file;
}
export function snapshot(folder) {
  const result = {};
  const visit = (parent, prefix) => { for (const [name, item] of parent.children) { if (item.kind === "directory") visit(item, prefix + name + "/"); else Object.defineProperty(result, prefix + name, { value: Buffer.from(item.bytes).toString("hex"), enumerable: true }); } };
  visit(folder, ""); return result;
}
export function snapshotTree(folder) {
  const directories = [];
  const visit = (parent, prefix) => { for (const [name, item] of parent.children) if (item.kind === "directory") { directories.push(prefix + name); visit(item, prefix + name + "/"); } };
  visit(folder, ""); return { files: snapshot(folder), directories: directories.sort() };
}
