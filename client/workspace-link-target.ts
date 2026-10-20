import type { Workspace, WorkspaceLeaf } from "./workspace";

/** The original Link tab gesture chooses a visible pane on mouse release. */
export function selectLinkedPane(
  workspace: Workspace,
  source: WorkspaceLeaf,
  requireSource: () => void,
  eligible: (leaf: WorkspaceLeaf) => boolean,
  accept: (leaf: WorkspaceLeaf) => void,
): () => void {
  const documents = new Set(workspace.leaves().map(leaf => leaf.containerEl.ownerDocument));
  const removals: (() => void)[] = [];
  let overlay: HTMLDivElement | null = null, stopped = false;
  const cancel = (): void => {
    if (stopped) { return; }
    stopped = true;
    for (const remove of removals.splice(0)) { remove(); }
    overlay?.remove(); overlay = null;
  };
  const current = (): boolean => {
    if (stopped) { return false; }
    try { requireSource(); return true; } catch { cancel(); return false; }
  };
  const targetAt = (event: MouseEvent): WorkspaceLeaf | null => {
    const doc = event.view?.document ?? (event.target as Node | null)?.ownerDocument;
    if (!doc || !documents.has(doc)) { return null; }
    const hit = doc.elementFromPoint(event.clientX, event.clientY);
    if (!hit) { return null; }
    const visible = workspace.leaves().filter(leaf => leaf.containerEl.ownerDocument === doc && leaf.isVisible());
    const target = visible.find(leaf => leaf.containerEl.contains(hit))
      ?? visible.find(leaf => leaf.parent.containerEl.contains(hit));
    return target && target !== source && eligible(target) ? target : null;
  };
  const move = (event: MouseEvent): void => {
    if (!current()) { return; }
    event.preventDefault();
    const target = targetAt(event);
    if (!target) { if (overlay) { overlay.hidden = true; } return; }
    const doc = target.containerEl.ownerDocument;
    if (!overlay || overlay.ownerDocument !== doc) {
      overlay?.remove(); overlay = doc.createElement("div");
      overlay.className = "workspace-drop-overlay";
      overlay.dataset.workspaceLinkTarget = target.id;
      overlay.setAttribute("aria-hidden", "true"); doc.body.append(overlay);
    }
    const bounds = target.containerEl.getBoundingClientRect();
    overlay.dataset.workspaceLinkTarget = target.id; overlay.hidden = false;
    overlay.style.transform = `translate(${bounds.left}px, ${bounds.top}px)`;
    overlay.style.width = bounds.width + "px"; overlay.style.height = bounds.height + "px";
  };
  const release = (event: MouseEvent): void => {
    if (!current()) { return; }
    const target = targetAt(event);
    cancel(); // Observers and the overlay are retired before group callbacks run.
    if (event.button === 0 && target) { requireSource(); if (eligible(target)) { accept(target); } }
  };
  const listen = (target: EventTarget, type: string, listener: EventListener): void => {
    target.addEventListener(type, listener, true);
    removals.push(() => target.removeEventListener(type, listener, true));
  };
  try {
    for (const doc of documents) {
      const win = doc.defaultView;
      if (!win) { continue; }
      listen(win, "mousemove", move as EventListener);
      listen(win, "mouseup", release as EventListener);
      // Capture also receives element blur while the target pane takes focus.
      listen(win, "blur", event => { if (event.target === win) { cancel(); } });
      listen(win, "pagehide", cancel);
      listen(win, "keydown", ((event: KeyboardEvent) => {
        if (event.key === "Escape" && !event.isComposing) { event.preventDefault(); cancel(); }
      }) as EventListener);
    }
    const ready = workspace.on("layout-ready", cancel); removals.push(() => workspace.offref(ready));
    // A press in the chosen pane may activate it before mouseup. Keep that
    // ordinary gesture alive; only a changed source retires the selection.
    const layout = workspace.on("layout-change", () => { if (current() && overlay) { overlay.hidden = true; } });
    removals.push(() => workspace.offref(layout));
    const vault = workspace.app.vault, ref = vault.on("snapshot-changed", () => { current(); });
    removals.push(() => vault.offref(ref));
    requireSource();
  } catch (error) { cancel(); throw error; }
  return cancel;
}
