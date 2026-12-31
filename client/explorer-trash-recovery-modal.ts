import type { App } from "./app";
import { Modal } from "./ui";
import { icon } from "./icons";
import { TFolder } from "./vault";
import { disposeTrashItemsPlan, reviewTrashItems, restoreTrashItems, type TrashItemsPlan } from "./trash-recovery";
import type { VaultTrashItem, VaultTrashItemInspection } from "./trash-recovery-contracts";

export class ExplorerTrashRecoveryModal extends Modal {
  private busy = false;
  private generation = 0;
  private plan: TrashItemsPlan | null = null;
  constructor(app: App, current: () => boolean, finished: (message: string) => void, ownerDocument?: Document) {
    super(app);
    this.setTitle("Recover vault trash"); this.containerEl.dataset.trashRecovery = ""; this.modalEl.className += " trash-recovery-modal";
    const doc = ownerDocument ?? this.contentEl.ownerDocument, root = app.vault.rootPath;
    const form = doc.createElement("form"), description = doc.createElement("p"), capability = doc.createElement("p"), filters = doc.createElement("div"), body = doc.createElement("div"), sources = doc.createElement("section"), details = doc.createElement("section"), list = doc.createElement("div"), preview = doc.createElement("pre"), reviewList = doc.createElement("div"), status = doc.createElement("p"), footer = doc.createElement("div");
    form.className = "trash-recovery-form"; description.className = "trash-recovery-description"; capability.className = "trash-recovery-capability"; filters.className = "trash-recovery-filters"; body.className = "trash-recovery-body"; sources.className = "trash-recovery-sources"; details.className = "trash-recovery-details"; footer.className = "trash-recovery-actions";
    description.textContent = "Inspect saved files and folder trees, then review exact destinations. Stored names are retained.";
    capability.dataset.trashRecoveryCapability = "";
    const search = doc.createElement("input"), folder = doc.createElement("select");
    const button = (name: string, label: string): HTMLButtonElement => { const element = doc.createElement("button"); element.type = "button"; element.textContent = label; element.setAttribute("data-trash-recovery-" + name, ""); return element; };
    const refresh = button("refresh", "Refresh trash"), review = button("review", "Review destinations"), confirm = button("confirm", "Restore items"), cancel = button("cancel", "Close"), download = button("download", "Download copy");
    confirm.type = "submit"; confirm.className = "mod-cta";
    search.type = "search"; search.placeholder = "Filter trash items…"; search.setAttribute("aria-label", "Filter trash items"); search.dataset.trashRecoverySearch = "";
    folder.dataset.trashRecoveryFolder = ""; folder.setAttribute("aria-label", "Restore into existing folder");
    const sourceTitle = doc.createElement("h3"), detailTitle = doc.createElement("h3"); sourceTitle.textContent = "Trash items"; detailTitle.textContent = "Saved contents and destinations";
    list.dataset.trashRecoveryEntries = ""; list.className = "trash-recovery-entries";
    preview.dataset.trashRecoveryPreview = ""; preview.className = "trash-recovery-preview"; preview.tabIndex = 0;
    reviewList.dataset.trashRecoveryDestinations = ""; reviewList.className = "trash-recovery-destinations";
    status.dataset.trashRecoveryStatus = ""; status.className = "trash-recovery-status"; status.setAttribute("role", "status");
    filters.append(search, refresh); sources.append(sourceTitle, list); details.append(detailTitle, folder, preview, download, reviewList); body.append(sources, details); footer.append(review, confirm, cancel);
    form.append(description, capability, filters, body, status, footer); this.contentEl.append(form);
    let entries: VaultTrashItem[] = [], selected = new Set<string>(), inspection: VaultTrashItemInspection | null = null, inspecting = 0, canRestore = false, maxCopy = 0, reviewing = false, loading = false, consumed = false;
    const owned = (): boolean => this.isOpen && this.containerEl.isConnected && root === app.vault.rootPath && !app.vault.readOnly && current()
      && [...doc.querySelectorAll(".modal-container")].at(-1) === this.containerEl;
    const selectedEntries = (): VaultTrashItem[] => entries.filter(entry => selected.has(entry.path));
    const selectionKey = (): string => JSON.stringify([folder.value, selectedEntries().map(e => [e.path, e.token])]);
    const invalidate = (): void => { ++this.generation; disposeTrashItemsPlan(this.plan); this.plan = null; reviewList.replaceChildren(); };
    const controls = (): void => {
      const available = owned(), blocked = this.busy || loading;
      search.disabled = refresh.disabled = blocked;
      folder.disabled = blocked || !canRestore || consumed || !available;
      review.disabled = blocked || reviewing || !available || !canRestore || consumed || !selected.size || selected.size > 20;
      confirm.disabled = blocked || !available || !canRestore || !this.plan || consumed;
      download.disabled = blocked || !available || !inspection || inspection.entry.kind !== "file" || inspection.entry.size! > maxCopy || consumed;
      cancel.disabled = this.busy;
      for (const check of list.querySelectorAll<HTMLInputElement>("input")) check.disabled = blocked || !canRestore || consumed || !available;
      for (const inspect of list.querySelectorAll<HTMLButtonElement>("button")) inspect.disabled = blocked || consumed || !available;
    };
    const usable = (): boolean => { if (owned()) return true; invalidate(); status.textContent = "The source Files pane or vault changed. Close this review and open recovery again."; controls(); return false; };
    const showInspection = (value: VaultTrashItemInspection): void => {
      if (value.content !== null) preview.textContent = value.content;
      else if (value.entry.kind === "file") preview.textContent = value.entry.name + "\n" + value.files[0].size + " saved bytes\nSHA-256 " + value.version + "\nBinary or non-previewable text; exact bytes are retained.";
      else preview.textContent = value.entry.name + "\n" + value.files.length + " files · " + value.folders.length + " descendant folders\n" + value.files.reduce((sum,f) => sum + f.size,0) + " saved bytes\n\n" + [
        ...value.folders.map(path => "Folder  " + path.slice(value.entry.path.length + 1)),
        ...value.files.map(file => "File    " + file.path.slice(value.entry.path.length + 1) + " (" + file.size + " bytes)")
      ].join("\n") + (!value.files.length && !value.folders.length ? "Empty folder" : "");
    };
    const draw = (): void => {
      list.replaceChildren(); const needle = search.value.toLocaleLowerCase();
      for (const entry of entries.filter(e => e.name.toLocaleLowerCase().includes(needle))) {
        const row = doc.createElement("div"), label = doc.createElement("label"), check = doc.createElement("input"), name = doc.createElement("span"), inspect = button("inspect", "Inspect");
        row.className = "trash-recovery-entry"; check.type = "checkbox"; check.checked = selected.has(entry.path); check.dataset.trashRecoveryEntry = entry.path; check.setAttribute("aria-label", "Select " + entry.name);
        name.textContent = entry.name; name.title = entry.path;
        const badge = doc.createElement("small"); badge.textContent = entry.kind === "folder" ? "Folder" : entry.size + " bytes";
        label.append(check, icon(entry.kind === "folder" ? "folder" : "file"), name, badge); inspect.dataset.trashRecoveryInspect = entry.path;
        check.addEventListener("change", () => { if (this.busy || consumed || !canRestore || !usable()) return; invalidate(); check.checked ? selected.add(entry.path) : selected.delete(entry.path); status.textContent = selected.size + " trash items selected. Review their complete destinations before restoring."; controls(); });
        inspect.addEventListener("click", () => {
          if (this.busy || consumed || !usable()) return;
          inspection = null; const revision = ++inspecting, generation = this.generation; preview.textContent = "Inspecting saved contents…"; controls();
          void app.vault.inspectTrashItem(entry).then(value => {
            if (!owned() || revision !== inspecting || generation !== this.generation) return;
            inspection = value; showInspection(value);
            status.textContent = entry.name + ": inspected " + value.files.length + " file(s), " + value.folders.length + " descendant folder(s). Originals remain in trash."; controls();
          }).catch(error => { if (owned() && revision === inspecting && generation === this.generation) { status.textContent = error instanceof Error ? error.message : String(error); preview.textContent = ""; controls(); } });
        });
        row.append(label, inspect); list.append(row);
      }
      controls();
    };
    const load = async (): Promise<void> => {
      if (this.busy || !usable()) return;
      invalidate(); const generation = this.generation; selected.clear(); inspection = null; ++inspecting; preview.textContent = "Select Inspect to see the saved file or complete tree."; list.replaceChildren(); loading = true; consumed = false; controls(); status.textContent = "Reading local vault trash…";
      try {
        const result = await app.vault.listTrashItems(); if (!owned() || generation !== this.generation) return;
        entries = result.entries; canRestore = result.canRestore && app.vault.supportsTrashRestore; maxCopy = result.maxCopyBytes;
        capability.textContent = canRestore ? "Windows native · Restore up to 20 reviewed items · No overwrites or folder merging · File-copy limit 16 MiB" : "Browser · Inspect trees and download file copies up to 16 MiB · Direct restore unavailable";
        capability.title = "Tree limit: " + result.maxReviewBytes / 1024 / 1024 + " MiB, 4096 files and 16384 entries. Restoring needs a fresh complete destination review.";
        folder.replaceChildren();
        const folders = [app.vault.getRoot(), ...app.vault.getAllLoadedFiles().filter((file): file is TFolder => file instanceof TFolder && !file.isRoot())].sort((a,b) => a.path.localeCompare(b.path));
        for (const target of folders) { const option = doc.createElement("option"); option.value = target.path; option.textContent = target.isRoot() ? "Vault root" : target.path; folder.append(option); } folder.value = "/";
        status.textContent = entries.length + " listed trash items. " + result.ignored + " unsafe, protected or oversized root entries unavailable. Complete tree review is required for restoration.";
        draw();
      } catch (error) { if (owned() && generation === this.generation) status.textContent = error instanceof Error ? error.message : String(error); }
      finally { if (generation === this.generation) { loading = false; controls(); } }
    };
    this.onOpen = () => { void load(); };
    search.addEventListener("input", () => { if (this.busy || !usable()) return; invalidate(); selected.clear(); inspection = null; ++inspecting; preview.textContent = "Select Inspect to see the saved file or complete tree."; draw(); status.textContent = "Filter changed. Review the current selection again."; });
    folder.addEventListener("change", () => { if (this.busy || !usable()) return; invalidate(); controls(); status.textContent = "Destination changed. Review every destination again."; });
    refresh.addEventListener("click", () => { void load(); });
    review.addEventListener("click", () => {
      if (this.busy || review.disabled || !usable()) return;
      invalidate(); const generation = this.generation, key = selectionKey(), target = app.vault.getFolderByPath(folder.value); reviewing = true; controls();
      if (!target) { reviewing = false; status.textContent = "Choose an existing restore folder."; controls(); return; }
      void reviewTrashItems(app, selectedEntries(), target, () => owned() && key === selectionKey()).then(plan => {
        if (!owned() || generation !== this.generation || key !== selectionKey()) { disposeTrashItemsPlan(plan); return; }
        this.plan = plan;
        for (const item of plan.review.items) {
          const section = doc.createElement("details"), title = doc.createElement("summary"), paths = doc.createElement("ul"); section.open = true; title.textContent = item.trashPath + " → " + item.newPath;
          for (const path of item.folders) { const row = doc.createElement("li"); row.textContent = "Folder " + item.newPath + path.slice(item.trashPath.length); paths.append(row); }
          for (const file of item.files) { const row = doc.createElement("li"); row.textContent = item.newPath + file.path.slice(item.trashPath.length) + " · " + file.size + " bytes"; row.title = "SHA-256 " + file.version; paths.append(row); }
          if (!item.files.length && !item.folders.length) { const row = doc.createElement("li"); row.textContent = "Empty folder"; paths.append(row); }
          section.append(title, paths); reviewList.append(section);
        }
        status.textContent = plan.review.items.length + " items reviewed. Originals are unchanged. Restore items confirms exactly these saved versions and complete destinations.";
      }).catch(error => { if (owned() && generation === this.generation) status.textContent = error instanceof Error ? error.message : String(error); }).finally(() => { reviewing = false; controls(); });
    });
    form.addEventListener("submit", event => {
      event.preventDefault(); if (this.busy || confirm.disabled || !this.plan || !usable()) return;
      const accepted = this.plan, key = selectionKey(); this.busy = true; ++this.generation; controls();
      void restoreTrashItems(app, accepted, () => owned() && key === selectionKey()).then(result => {
        this.plan = null; consumed = true; selected.clear(); inspection = null;
        const message = "Acknowledged " + result.restored.length + " of " + accepted.review.items.length + " item(s) restored." + (result.error ? " " + result.error : " Complete saved files and empty folders were retained. Refresh to browse remaining trash.");
        status.textContent = message; finished(message);
      }).catch(error => { this.plan = null; consumed = true; status.textContent = error instanceof Error ? error.message : String(error); finished(status.textContent); }).finally(() => { this.busy = false; controls(); });
    });
    download.addEventListener("click", () => {
      if (this.busy || download.disabled || !inspection || !usable()) return;
      const accepted = inspection; invalidate(); const generation = this.generation; this.busy = true; controls();
      void app.vault.readTrashItemCopy(accepted).then(bytes => {
        if (!owned() || generation !== this.generation) return;
        const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
        try { const link = doc.createElement("a"); link.href = url; link.download = accepted.entry.name; link.click(); }
        finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
        status.textContent = "Download requested for " + accepted.entry.name + ". Exact saved bytes were checked again; the trash original was kept.";
      }).catch(error => { if (owned() && generation === this.generation) { inspection = null; status.textContent = error instanceof Error ? error.message : String(error); } }).finally(() => { this.busy = false; controls(); });
    });
    cancel.addEventListener("click", () => this.close()); controls();
  }
  override close(): void { if (!this.busy) { ++this.generation; disposeTrashItemsPlan(this.plan); this.plan = null; super.close(); } }
  dispose(): void { ++this.generation; disposeTrashItemsPlan(this.plan); this.plan = null; super.close(); }
}
