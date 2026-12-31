import type { App, Command } from "./app";
import { clearError, element, reportError } from "./dom";
import { icon, iconButton } from "./icons";
import { MarkdownView, WorkspaceWindow, type Workspace, type WorkspaceLeaf, type PaneType } from "./workspace";
import { Keymap, Notice } from "./ui";
import { rankSwitcherItems } from "./quick-switcher-model";
import type { NavigationMatch } from "./navigation-fuzzy";
import { ownerDoc } from "./realm";
import { canRunDockAction, dockActions, runDockAction } from "./workspace-dock";
import { tabCloseCommands } from "./workspace-tab-close";
import { FileExplorerView } from "./file-explorer-view";
import { switcherFileType } from "./file-type-policy";
import { OutlineView } from "./outline-view";
import { SidebarExplorer } from "./sidebar-explorer";
import type { ViewCreator } from "./views";
import { Menu } from "./menu";
import { captureFileMenuSource } from "./file-menu-source";
import { registerLinkedViewMenu } from "./linked-view-menu";
import { parseFrontMatterAliases, parseMarkdown, type CachedMetadata, type HeadingCache } from "./markdown";
import { WordCountController } from "./word-count-controller";
import { outlineLabel } from "./outline-labels";
import { outlineNodes, outlineState } from "./outline-model";
import { outlineToolbarActions, setFoldButtonState, setToolbarToggleState } from "./navigation-controls";
import { parseLinktext } from "./links";
import { TAbstractFile, TFile } from "./vault";
import { MarkdownAutosaveUI } from "./markdown-autosave-ui";
import { Bookmarks } from "./bookmarks";
import { handleDocumentSearchShortcut } from "./document-search-controls";
import { appendPickerText, pickerMatchRanges, pickerShortcutLabels, renderPickerInstructions, type PickerKind } from "./picker-presentation";
import { HelpController } from "./help";
import { canUseNativeFiles, captureNativeFileAction, nativeRevealTitle, showNativeVaultMenu } from "./native-file-actions";
import { captureFileMove } from "./file-move";
import { commandChoiceUnchanged, commandMatches, commandPaletteOrder, rememberCommandChoice } from "./command-palette-model";

interface PickerItem {
  id: string;
  name: string;
  detail: string;
  pinned?: boolean;
  create?: boolean;
  unresolved?: string;
  path?: string;
  alias?: string;
  recent?: number;
  bookmark?: string;
  downranked?: boolean;
  switcherMatch?: NavigationMatch;
  switcherNameOffset?: number;
  commandMatches?: readonly (readonly [number, number])[];
  action: (newTab: PaneType) => Promise<void>;
}

function switcherOptions(app: App): { showExistingOnly: boolean; showAttachments: boolean; showAllFileTypes: boolean } {
  const { showExistingOnly, showAttachments, showAllFileTypes } = app.core.state("switcher").settings;
  if (typeof showExistingOnly !== "boolean" || typeof showAttachments !== "boolean" || typeof showAllFileTypes !== "boolean") {
    throw new Error("Quick switcher visibility settings must be Boolean.");
  }
  return { showExistingOnly, showAttachments, showAllFileTypes };
}

function switcherAccepts(file: TFile, options: ReturnType<typeof switcherOptions>, workspace: Workspace): boolean {
  return switcherFileType(file.extension, options, extension => workspace.viewTypeForExtension(extension));
}

interface OutlineEntry {
  key: string;
  level: number;
  children: HTMLUListElement;
  toggle: HTMLButtonElement;
}

function matchScore(text: string, query: string): number | null {
  const value = text.toLocaleLowerCase();
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  let score = 0;
  for (const word of words) {
    const contiguous = value.indexOf(word);
    if (contiguous >= 0) {
      score += contiguous + (contiguous === 0 ? -30 : 0);
      continue;
    }
    let position = 0;
    for (const character of word) {
      const next = value.indexOf(character, position);
      if (next < 0) {
        return null;
      }
      score += 12 + next - position;
      position = next + 1;
    }
  }
  return score;
}

export class DesktopUI {
  private readonly autosave: MarkdownAutosaveUI;
  private wordCounter: WordCountController | null = null;
  private readonly explorer: SidebarExplorer;
  private readonly picker = document.createElement("dialog");
  private readonly input = document.createElement("input");
  private readonly results = document.createElement("div");
  private readonly caption = document.createElement("h2");
  private readonly instructions = document.createElement("div");
  private readonly shortcutHints = new Map<string, string>();
  private items: PickerItem[] = [];
  private visible: PickerItem[] = [];
  private selection = 0;
  private lastOutline = "";
  private outlineFile = "";
  private readonly foldedHeadings = new Set<string>();
  private outlineEvents: AbortController | null = null;
  private readonly outlineShell = document.createElement("div");
  private readonly outlineControls = document.createElement("div");
  private readonly outlineFilter = document.createElement("input");
  private readonly outlineBody = document.createElement("div");
  private readonly outlineButtons = new Map<string, HTMLButtonElement>();
  private readonly filteredOutlineFolds = new Set<string>();
  private outlineSearchShown = false;
  private outlineQuery = "";
  private outlineFollowCursor = false;
  private outlineRoot: string | null = null;
  private outlineFoldAll: ((collapsed?: boolean) => void) | null = null;

  constructor(private readonly app: App) {
    this.autosave = new MarkdownAutosaveUI(app);
    this.explorer = new SidebarExplorer(app);
    this.app.help = new HelpController(app);
    this.installOutlineControls();
    this.picker.id = "desktop-picker";
    this.picker.className = "prompt picker-dialog";
    this.picker.setAttribute("aria-labelledby", "desktop-picker-title");
    this.caption.id = "desktop-picker-title";
    this.caption.className = "prompt-title";
    this.input.className = "prompt-input";
    this.input.autocomplete = "off";
    this.input.spellcheck = false;
    this.input.setAttribute("role", "combobox");
    this.input.setAttribute("aria-autocomplete", "list");
    this.input.setAttribute("aria-controls", "desktop-picker-results");
    this.input.setAttribute("aria-expanded", "true");
    this.input.setAttribute("aria-describedby", "desktop-picker-instructions");
    this.results.id = "desktop-picker-results";
    this.results.className = "suggestion-container";
    this.results.setAttribute("role", "listbox");
    this.instructions.id = "desktop-picker-instructions";
    this.instructions.className = "prompt-instructions";
    this.picker.append(this.caption, this.input, this.results, this.instructions);
    element("desktop-overlays").appendChild(this.picker);
    this.input.addEventListener("input", () => { this.selection = 0; this.renderResults(); });
    this.input.addEventListener("keydown", event => this.onPickerKeyDown(event));
    this.picker.addEventListener("click", event => {
      if (event.target === this.picker) {
        this.picker.close();
      }
    });
    this.picker.addEventListener("close", () => {
      const document = this.picker.ownerDocument;
      if (document.querySelector("dialog[open], .modal-container, .menu") || !this.app.current) { return; }
      // A command or later gesture can focus its own control before the queued
      // dialog close event. Return to the note only when that focus was lost.
      const focused = document.activeElement;
      if (focused && focused !== document.body && focused !== document.documentElement && focused.isConnected
        && !this.picker.contains(focused) && !focused.matches(":disabled") && !focused.closest("[inert]") && focused.checkVisibility({ checkVisibilityCSS: true })) { return; }
      this.app.workspace.activeLeaf.view.focus();
    });
    this.registerCommands();
    this.installInterfaceMenus();
    this.installFileActions();
    this.app.core.on("changed", () => { Menu.dismiss(); this.updateCoreVisibility(); this.refreshSwitcher(); this.updateWordCount(); });
    document.addEventListener("selectionchange", () => {
      if (this.app.workspace.getActiveViewOfType(MarkdownView)?.getMode() === "preview") { this.updateWordCount(); }
    });
    this.app.workspace.on("active-leaf-change", () => Menu.dismiss());
    this.app.workspace.on("interface-change", () => Menu.dismiss());
    this.app.workspace.on("file-open", () => Menu.dismiss());
    this.app.workspace.on("recent-files-changed", () => this.refreshSwitcher());
    this.app.workspace.on("extensions-changed", () => this.refreshSwitcher());
    const bookmarks = this.app.core.getPluginById("bookmarks")?.instance;
    if (bookmarks instanceof Bookmarks) { bookmarks.on("changed", () => this.refreshSwitcher()); }
    this.app.editorChanged = () => this.updateEditorChrome();
    this.app.metadataCache.on("finished", () => {
      const issues = this.app.metadataCache.getIssues();
      const status = element("metadata-status");
      status.textContent = issues.length ? `${issues.length} metadata issue${issues.length === 1 ? "" : "s"}` : this.app.vault.lazy ? `GitHub · read-only · partial index: ${this.app.metadataCache.getDocuments().length}/${this.app.vault.getMarkdownFiles().length} notes loaded` : this.app.vault.indexComplete ? `GitHub · read-only · complete index: ${this.app.metadataCache.getDocuments().length} notes` : "";
      status.title = issues.map(issue => `${issue.path}: ${issue.message}`).join("\n");
      this.refreshSwitcher();
    });
    this.app.scope.register(null, null, event => {
      if (handleDocumentSearchShortcut(event)) { return false; }
      if (this.app.hotkeyManager.handle(event, { modal: Boolean(ownerDoc(event).querySelector("dialog[open], .modal-container")) })) { return false; }
      this.onAppKeyDown(event);
      return event.defaultPrevented ? false : undefined;
    });
    // One handler serves the main document and every popout document, so hotkeys, scopes and plugin keymaps have a single owner.
    const onDocumentKey = (event: KeyboardEvent): void => {
      const doc = ownerDoc(event);
      if (event.defaultPrevented || event.isComposing || this.app.changingVault || document.querySelector("#vault-dialog[open]")) { return; }
      if (doc.querySelector(".menu") && !event.ctrlKey && !event.metaKey) { return; }
      try { this.app.keymap.handle(event); } catch (error) { reportError(error); }
    };
    document.addEventListener("keydown", onDocumentKey, { capture: true });
    this.app.workspace.onWindowKeydown = onDocumentKey;
    this.installSidebarResize("left");
    this.installSidebarResize("right");
    const vaultDialog = element("vault-dialog");
    vaultDialog.addEventListener("cancel", event => {
      if (!this.app.vault.rootPath || vaultDialog.dataset.busy === "true") {
        event.preventDefault();
      }
    });
    document.querySelectorAll<HTMLButtonElement>("[data-close-dialog]").forEach(button => {
      button.addEventListener("click", () => {
        const dialog = document.getElementById(button.dataset.closeDialog ?? "");
        if (dialog instanceof HTMLDialogElement) {
          dialog.close();
        } else {
          reportError(new Error("The requested desktop dialog does not exist."));
        }
      });
    });
  }

  private installInterfaceMenus(): void {
    const vaultSwitcher = document.getElementById("vault-switcher");
    vaultSwitcher?.addEventListener("contextmenu", event => { showNativeVaultMenu(this.app, vaultSwitcher, event); });
    vaultSwitcher?.addEventListener("keydown", event => {
      if (!event.isComposing && !event.ctrlKey && !event.altKey && !event.metaKey && (event.key === "ContextMenu" || event.key === "F10" && event.shiftKey)) {
        showNativeVaultMenu(this.app, vaultSwitcher, event);
      }
    });
    const left = document.getElementById("left-sidebar-toggle"), ribbon = document.querySelector<HTMLElement>(".workspace-ribbon");
    if (ribbon) { this.app.ribbon.install(ribbon); }
    const show = (event: MouseEvent | KeyboardEvent, ribbonOnly: boolean): void => {
      if (event.defaultPrevented || this.app.changingVault || !this.app.interface.ready || !this.app.workspace.layoutReady
        || this.app.workspace.isChangingLayout || this.app.workspace.isChangingFiles || this.app.core.busy) { return; }
      event.preventDefault();
      const root = this.app.vault.rootPath, workspace = this.app.workspace, visible = this.app.interface.ribbonVisible;
      const current = (): boolean => root === this.app.vault.rootPath && workspace === this.app.workspace && this.app.interface.ready
        && this.app.interface.ribbonVisible === visible && !this.app.changingVault && !workspace.isChangingLayout && !workspace.isChangingFiles;
      const menu = new Menu(); menu.dom.dataset.interfaceMenu = ribbonOnly ? "ribbon" : "sidebar";
      if (!ribbonOnly) {
        menu.addItem(item => item.setTitle("Left sidebar").setIcon("panel-left").setChecked(!workspace.leftSplit.collapsed).onClick(() => { if (current()) { workspace.leftSplit.toggle(); } }));
        menu.addItem(item => item.setTitle("Ribbon").setIcon("panel-left-close").setChecked(visible).onClick(() => { if (current()) { this.app.commands.executeCommandById("app:toggle-ribbon"); } }));
      } else {
        if (this.app.ribbon.ready) { this.app.ribbon.addMenuItems(menu); }
        menu.addItem(item => item.setSection("ribbon").setTitle("Hide ribbon").setIcon("panel-left-close").onClick(() => { if (current() && visible) { this.app.commands.executeCommandById("app:toggle-ribbon"); } }));
      }
      if (event instanceof MouseEvent && event.type === "contextmenu") { menu.showAtMouseEvent(event); }
      else { const target = ribbonOnly ? ribbon : left; if (target) { const bounds = target.getBoundingClientRect(); menu.showAtPosition({ x: bounds.left, y: bounds.bottom }); } }
    };
    left?.setAttribute("aria-haspopup", "menu");
    left?.addEventListener("contextmenu", event => show(event, false));
    left?.addEventListener("keydown", event => { if (!event.isComposing && !event.ctrlKey && !event.altKey && !event.metaKey && (event.key === "ContextMenu" || event.key === "F10" && event.shiftKey)) { show(event, false); } });
    ribbon?.addEventListener("contextmenu", event => { if (!event.defaultPrevented) { show(event, true); } });
    ribbon?.addEventListener("keydown", event => { if (!event.isComposing && !event.ctrlKey && !event.altKey && !event.metaKey && (event.key === "ContextMenu" || event.key === "F10" && event.shiftKey)) { show(event, true); } });
  }

  private registerCommands(): void {
    const owned = new Map<string, Command[]>();
    const add = (id: string, name: string, action: () => unknown, shortcut = "", needsFile = false): void => {
      const command: Command = { id, name, callback: action, requiresFile: needsFile };
      const owner = id.split(":")[0];
      if (["command-palette", "switcher", "file-explorer", "outline"].includes(owner)) {
        const commands = owned.get(owner) ?? [];
        commands.push(command);
        owned.set(owner, commands);
      } else {
        this.app.commands.addCommand(command);
      }
      this.shortcutHints.set(id, shortcut);
    };
    const desktopAction = (action: string) => this.app.dotNet.invokeMethodAsync("OnDesktopAction", action);
    add("command-palette:open", "Open command palette", () => this.openPicker("commands"), "Ctrl+P");
    add("switcher:open", "Open quick switcher", () => this.openPicker("files"), "Ctrl+O");
    add("file-explorer:new-file", "Create new note", () => desktopAction("new-note"), "Ctrl+N");
    add("workspace:new-file", "Create new note", () => desktopAction("new-note"), "Ctrl+N");
    add("app:open-vault", "Open or create a vault", () => desktopAction("open-vault"));
    add("app:open-settings", "Open settings", () => desktopAction("settings"), "Ctrl+,");
    add("app:open-help", "Open help", () => this.app.openHelp(), "F1");
    for (const [id, name, action] of [["open", "Open in default app", "open"], ["show", nativeRevealTitle(), "reveal"]] as const) {
      this.app.commands.addCommand({ id: "open-with-default-app:" + id, name, icon: id === "show" ? "lucide-files" : "lucide-arrow-up-right", checkCallback: checking => {
        const workspace = this.app.workspace, leaf = workspace.activeLeaf, file = workspace.getActiveFile();
        if (!file || !canUseNativeFiles(this.app)) { return false; }
        const captured = captureNativeFileAction(this.app, file, action, leaf.view.containerEl.ownerDocument, leaf);
        if (!captured) { return false; }
        if (!checking) { workspace.track(captured.run()).catch(reportError); }
        return true;
      } });
      this.shortcutHints.set("open-with-default-app:" + id, "");
    }
    add("workspace:new-tab", "New tab", () => {
      this.app.workspace.setActiveLeaf(this.app.workspace.getLeaf("tab"));
    }, "Ctrl+T");
    add("workspace:close", "Close current tab", () => this.app.workspace.closeLeaf(this.app.workspace.activeLeaf), "Ctrl+W");
    this.app.commands.addCommand({ id: "file-explorer:duplicate-file", name: /Mac/.test(globalThis.navigator?.platform ?? "") ? "Duplicate current file" : "Make a copy of the current file", checkCallback: checking => {
      const file = this.app.workspace.getActiveFile();
      if (!this.app.fileManager.canMakeCopy(file)) { return false; }
      if (!checking) { this.app.workspace.track(this.app.fileManager.makeCopy(file!, true)).catch(reportError); }
      return true;
    } });
    this.shortcutHints.set("file-explorer:duplicate-file", "");
    for (const { id, name, mode } of tabCloseCommands) {
      this.app.commands.addCommand({ id, name, checkCallback: checking => {
        const workspace = this.app.workspace, leaf = workspace.activeLeaf, tree = leaf.getRoot();
        if (!workspace.layoutReady || !workspace.canCloseLeaf(leaf) || leaf.isBusy || this.app.core.busy || tree === workspace.leftSplit || tree === workspace.rightSplit
          || !workspace.canMoveLeaf(leaf, leaf.parent, leaf.parent.children.length)) { return false; }
        const action = workspace.getTabCloseAction(leaf, mode);
        if (mode === "window-others" && !action || mode === "others" && leaf.parent.children.length < 2) { return false; }
        if (!checking) { action?.run().catch(reportError); }
        return true;
      } });
      this.shortcutHints.set(id, "");
    }
    this.app.commands.addCommand({ id: "workspace:toggle-stacked-tabs", name: "Toggle stacked tabs", icon: "layers", checkCallback: checking => {
      const workspace = this.app.workspace, group = workspace.activeLeaf?.parent;
      if (!group || !workspace.canStackTabs?.(group)) { return false; }
      if (!checking) { group.setStacked(!group.isStacked); } return true;
    } });
    this.shortcutHints.set("workspace:toggle-stacked-tabs", "");
    add("workspace:split-vertical", "Split right", () => this.app.workspace.duplicateLeaf(this.app.workspace.activeLeaf, "split", "vertical"), "Ctrl+\\");
    add("workspace:split-horizontal", "Split down", () => this.app.workspace.duplicateLeaf(this.app.workspace.activeLeaf, "split", "horizontal"));
    for (const move of [
      { id: "left", title: "Move tab left", direction: -1, pane: false, shortcut: "Ctrl+Shift+PageUp" },
      { id: "right", title: "Move tab right", direction: 1, pane: false, shortcut: "Ctrl+Shift+PageDown" },
      { id: "to-previous-pane", title: "Move tab to previous pane", direction: -1, pane: true, shortcut: "" },
      { id: "to-next-pane", title: "Move tab to next pane", direction: 1, pane: true, shortcut: "" },
    ] as const) {
      const id = "workspace:move-tab-" + move.id;
      this.app.commands.addCommand({ id, name: move.title, checkCallback: checking => {
        const leaf = this.app.workspace.activeLeaf;
        const target = this.app.workspace.tabDestination(leaf, move.direction, move.pane);
        if (!target) { return false; }
        if (!checking) {
          this.app.workspace.moveLeaf(leaf, target.parent, target.index);
          leaf.tabHeaderEl.focus();
          leaf.tabHeaderEl.scrollIntoView({ block: "nearest", inline: "nearest" });
        }
        return true;
      } });
      this.shortcutHints.set(id, move.shortcut);
    }
    for (const action of dockActions) {
      const id = "workspace:" + action.id.replace(/^to-/, "move-tab-to-").replace(/^dock-/, "dock-tab-");
      this.app.commands.addCommand({ id, name: action.title, checkCallback: checking => {
        const leaf = this.app.workspace.activeLeaf;
        if (!canRunDockAction(this.app.workspace, leaf, action)) { return false; }
        if (!checking) {
          runDockAction(this.app.workspace, leaf, action);
          leaf.tabHeaderEl.focus();
        }
        return true;
      } });
      this.shortcutHints.set(id, "");
    }
    const windowOf = (leaf: WorkspaceLeaf): WorkspaceWindow | null => { const root = leaf.getRoot(); return root instanceof WorkspaceWindow ? root : null; };
    const guarded = (action: () => unknown): void => {
      try { const result = action(); if (result instanceof Promise) { result.catch(error => new Notice(error instanceof Error ? error.message : String(error), 8000)); } }
      catch (error) { new Notice(error instanceof Error ? error.message : String(error), 8000); }
    };
    this.app.commands.addCommand({ id: "workspace:popout-tab", name: "Move tab to new window", checkCallback: checking => {
      const leaf = this.app.workspace.activeLeaf;
      if (windowOf(leaf) || !this.app.workspace.canPopoutLeaf(leaf)) { return false; }
      if (!checking) { guarded(() => this.app.workspace.popoutLeaf(leaf)); }
      return true;
    } });
    this.app.commands.addCommand({ id: "workspace:return-window", name: "Return window to main area", checkCallback: checking => {
      const win = windowOf(this.app.workspace.activeLeaf);
      if (!win) { return false; }
      if (!checking) { guarded(() => this.app.workspace.returnWindow(win)); }
      return true;
    } });
    this.app.commands.addCommand({ id: "workspace:close-window", name: "Close window", checkCallback: checking => {
      const win = windowOf(this.app.workspace.activeLeaf);
      if (!win) { return false; }
      if (!checking) { guarded(() => this.app.workspace.closeWindow(win)); }
      return true;
    } });
    this.app.commands.addCommand({ id: "workspace:link-pane-tabs", name: "Link tabs in this pane", checkCallback: checking => {
      const leaves = this.app.workspace.activeLeaf.parent.children.filter(child => !child.isDeferred || child === this.app.workspace.activeLeaf);
      if (leaves.length < 2) { return false; }
      if (!checking) { guarded(() => this.app.workspace.linkLeaves(leaves)); }
      return true;
    } });
    this.app.commands.addCommand({ id: "workspace:unlink-tab", name: "Unlink current tab", checkCallback: checking => {
      const leaf = this.app.workspace.activeLeaf;
      if (!this.app.workspace.getGroup(leaf)) { return false; }
      if (!checking) { guarded(() => leaf.setGroup(null)); }
      return true;
    } });
    this.app.commands.addCommand({ id: "workspace:retry-popout-windows", name: "Retry saved popout windows", checkCallback: checking => {
      if (!this.app.workspace.pendingPopoutCount) { return false; }
      if (!checking) { guarded(() => { const opened = this.app.workspace.retryPendingWindows(); new Notice(opened ? `Opened ${opened} saved popout window(s).` : "No saved popout window could open."); }); }
      return true;
    } });
    this.app.commands.addCommand({ id: "workspace:fold-popout-windows", name: "Keep saved popout tabs in the main window", checkCallback: checking => {
      if (!this.app.workspace.pendingPopoutCount) { return false; }
      if (!checking) { guarded(() => { this.app.workspace.foldPendingWindows(); new Notice("Saved popout window arrangement was reset; its tabs stay in the main window."); }); }
      return true;
    } });
    for (const id of ["workspace:popout-tab", "workspace:return-window", "workspace:close-window", "workspace:link-pane-tabs", "workspace:unlink-tab", "workspace:retry-popout-windows", "workspace:fold-popout-windows"]) { this.shortcutHints.set(id, ""); }
    add("workspace:toggle-pin", "Toggle pin on current tab", () => this.app.workspace.activeLeaf.togglePinned());
    add("workspace:go-back", "Navigate back", () => this.app.workspace.navigate(this.app.workspace.activeLeaf, -1), "Alt+Left");
    add("workspace:go-forward", "Navigate forward", () => this.app.workspace.navigate(this.app.workspace.activeLeaf, 1), "Alt+Right");
    for (const [id, name, direction] of [["app:go-back", "Navigate back (Obsidian command ID)", -1], ["app:go-forward", "Navigate forward (Obsidian command ID)", 1]] as const) {
      this.app.commands.addCommand({ id, name, checkCallback: checking => {
        const leaf = this.app.workspace.activeLeaf;
        if (!this.app.workspace.canNavigate(leaf, direction)) { return false; }
        if (!checking) { this.app.workspace.navigate(leaf, direction).catch(reportError); }
        return true;
      } });
      this.shortcutHints.set(id, "");
    }
    add("workspace:save-file", "Save all open notes", () => this.app.saveAll());
    this.app.commands.addCommand({
      id: "editor:save-file",
      name: "Save current file",
      checkCallback: checking => {
        if (!this.app.workspace.getActiveFile()) { return false; }
        if (!checking) {
          const root = this.app.vault.rootPath;
          // Synchronous command wrappers can still format the buffer after this callback.
          Promise.resolve().then(() => {
            if (root !== this.app.vault.rootPath || this.app.changingVault) {
              throw new Error("The vault changed before the save command could start. No new vault was saved.");
            }
            return this.app.saveAll();
          }).catch(reportError);
        }
        return true;
      },
    });
    this.shortcutHints.set("editor:save-file", "Ctrl+S");
    add("workspace:reload-file", "Reload current note from disk", () => this.reloadCurrent(), "", true);
    this.app.commands.addCommand({
      id: "markdown:toggle-preview",
      name: "Toggle reading view",
      checkCallback: checking => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!view?.file) {
          return false;
        }
        if (!checking) {
          view.toggleMode();
        }
        return true;
      },
    });
    this.shortcutHints.set("markdown:toggle-preview", "Ctrl+E");
    add("workspace:toggle-left-sidebar", "Toggle left sidebar", () => this.app.workspace.leftSplit.toggle());
    this.app.commands.addCommand({ id: "app:toggle-ribbon", name: "Toggle ribbon", checkCallback: checking => {
      if (!this.app.interface.ready || !this.app.workspace.layoutReady || this.app.changingVault || this.app.workspace.isChangingLayout || this.app.workspace.isChangingFiles || this.app.core.busy) { return false; }
      if (!checking) { this.app.interface.setRibbonVisible(!this.app.interface.ribbonVisible).catch(reportError); }
      return true;
    } });
    this.app.commands.addCommand({ id: "app:manage-ribbon", name: "Manage ribbon", checkCallback: checking => {
      if (!this.app.ribbon.ready || this.app.changingVault || this.app.core.busy) { return false; }
      if (!checking) { this.app.ribbon.open(); } return true;
    } });
    add("workspace:toggle-right-sidebar", "Toggle right sidebar", () => this.app.workspace.rightSplit.toggle());
    add("outline:open", "Show outline", () => this.app.sidebars.show("outline"));
    add("outline:open-view", "Open Outline in a tab", async () => {
      await this.app.workspace.getLeaf("tab").setViewState({ type: "outline", state: {}, active: true });
    });
    add("file-explorer:refresh", "Refresh vault file list", () => this.refreshFiles());
    add("file-explorer:open-view", "Open Files in a tab", async () => {
      await this.app.workspace.getLeaf("tab").setViewState({ type: "file-explorer", state: {}, active: true });
    });
    add("file-explorer:new-folder", "Create new folder", () => this.app.fileManager.editDialog("folder"));
    this.app.commands.addCommand({ id: "file-explorer:move-file", name: "Move current file to...", icon: "folder-tree", checkCallback: checking => {
      const workspace = this.app.workspace, leaf = workspace.activeLeaf, file = workspace.getActiveFile();
      if (!file || !this.app.core.isEnabled("file-explorer")) { return false; }
      const captured = captureFileMove(this.app, [file], leaf.view.containerEl.ownerDocument, leaf);
      if (!captured?.current()) { return false; }
      if (!checking) { captured.open(); } return true;
    } });
    this.shortcutHints.set("file-explorer:move-file", "");
    add("file-explorer:rename-file", "Rename or move current file", () => {
      const file = this.app.workspace.getActiveFile();
      if (!file) { throw new Error("Open a file before renaming it."); }
      this.app.fileManager.editDialog("rename", file);
    });
    add("file-explorer:trash-file", "Delete current file", () => {
      const file = this.app.workspace.getActiveFile();
      if (!file) { throw new Error("Open a file before moving it to trash."); }
      const leaf = this.app.workspace.activeLeaf;
      return this.app.fileManager.promptForDeletion(file, { document: leaf.containerEl.ownerDocument, leaf });
    });
    this.app.commands.addCommand({ id: "app:delete-file", name: "Delete current file", icon: "trash-2", checkCallback: checking => {
      const workspace = this.app.workspace, leaf = workspace.activeLeaf, file = workspace.getActiveFile();
      if (!file || this.app.vault.readOnly || this.app.changingVault || workspace.isChangingLayout || workspace.isChangingFiles || this.app.core.busy) { return false; }
      if (!checking) { this.app.fileManager.promptForDeletion(file, { document: leaf.containerEl.ownerDocument, leaf }).catch(reportError); }
      return true;
    } });
    this.shortcutHints.set("app:delete-file", "");
    add("file-explorer:file-actions", "Show current file actions", () => {
      const file = this.app.workspace.getActiveFile();
      if (!file) { throw new Error("Open a file to show its actions, or right-click an entry in the file tree."); }
      this.app.fileManager.openActions(file.path);
    });
    add("file-explorer:collapse-all", "Collapse all folders", () => {
      this.explorer.foldAll(true);
    });
    add("workspace:pane-options", "Open pane options", () => this.app.workspace.activeLeaf.showPaneMenu());
    add("workspace:import-obsidian-layout", "Import Obsidian active workspace", () => this.app.workspace.importObsidianWorkspace());
    add("workspace:reset-layout", "Reset workspace layout", async () => {
      if (window.confirm("Save open notes and replace this application's saved layout with an empty workspace? Obsidian's own workspace.json is not modified.")) {
        await this.app.workspace.resetLayout();
      }
    });
    for (const [owner, commands] of owned) {
      const app = this.app;
      const instance = owner === "file-explorer" ? {
        id: owner, app,
        get options() { return app.core.state(owner).settings; },
        revealInFolder: (file: TAbstractFile) => this.revealInFolder(file),
      } : undefined;
      const views: Readonly<Record<string, ViewCreator>> = owner === "file-explorer" ? { "file-explorer": (leaf: WorkspaceLeaf) => new FileExplorerView(leaf) }
        : owner === "outline" ? { outline: (leaf: WorkspaceLeaf) => new OutlineView(leaf) } : {};
      this.app.core.register(owner, async () => {
        const removeCommands = this.app.commands.install(commands);
        const removeView = owner === "file-explorer"
          ? this.app.sidebars.register(owner, "Files", "left", element("file-explorer-view"), icon("folder"), (menu, current) => this.explorer.onPaneMenu(menu, current))
          : owner === "outline"
            ? this.app.sidebars.register(owner, "Outline", "right", element("outline-view"), icon("panel-right"), (menu, current) => this.outlinePaneMenu(menu, current))
            : null;
        let closeViews: (() => void | Promise<void>) | undefined;
        try { if (Object.keys(views).length) { closeViews = await this.app.core.installViews(owner, views); } }
        catch (error) { removeView?.(); removeCommands(); throw error; }
        const removeLinkedMenu = owner === "outline" ? registerLinkedViewMenu(this.app, { id: owner, type: "outline", title: "Outline", icon: "lucide-list", direction: "vertical", markdownOnly: true }) : undefined;
        const ribbonControl = document.querySelector<HTMLElement>(`[data-ribbon-owner="${owner}"]`);
        const removeRibbon = ribbonControl ? this.app.ribbon.register(owner,
          owner === "switcher" ? "Open quick switcher" : "Open command palette", owner === "switcher" ? "lucide-file-search" : "lucide-terminal", ribbonControl) : null;
        return async () => {
          removeRibbon?.();
          await closeViews?.();
          removeLinkedMenu?.();
          if (owner === "file-explorer") { this.app.fileManager.cancelPrompts(); }
          removeView?.();
          removeCommands();
          if ((owner === "command-palette" && this.picker.dataset.picker === "commands") || (owner === "switcher" && this.picker.dataset.picker === "files")) {
            this.picker.close();
          }
          if (owner === "outline") {
            element("outline-content").replaceChildren();
          }
        };
      }, instance, views);
    }
    this.app.core.register("word-count", () => () => { this.getWordCounter().reset(); element("editor-statistics").replaceChildren(); }, this.getWordCounter());
  }

  private updateCoreVisibility(): void {
    for (const id of ["file-explorer", "command-palette", "switcher", "outline", "word-count"]) {
      document.body.classList.toggle(`core-${id}-disabled`, !this.app.core.isEnabled(id));
    }
    this.updateEditorChrome();
  }

  private revealInFolder(file: TAbstractFile): void {
    if (this.app.changingVault || !this.app.core.isEnabled("file-explorer") || !(file instanceof TAbstractFile) || this.app.vault.getAbstractFileByPath(file.path) !== file) {
      throw new Error("Reveal requires an enabled file explorer and a file or folder in the selected vault.");
    }
    this.app.sidebars.show("file-explorer");
    const tree = element("file-explorer-view").querySelector<HTMLElement>(".file-tree");
    const entry = file === this.app.vault.getRoot() ? tree : tree?.querySelector<HTMLElement>(`[data-note-path="${CSS.escape(file.path)}"],[data-folder-path="${CSS.escape(file.path)}"]`);
    if (!entry) { throw new Error(`The file explorer has not rendered this entry: ${file.path}`); }
    for (let parent = entry.parentElement; parent && parent !== tree; parent = parent.parentElement) {
      if (parent instanceof HTMLDetailsElement) { parent.open = true; }
    }
    if (entry instanceof HTMLDetailsElement) { entry.open = true; }
    entry.scrollIntoView({ block: "center" });
    (entry instanceof HTMLDetailsElement ? entry.querySelector<HTMLElement>(":scope > summary") : entry)?.focus();
  }

  async perform(id: string): Promise<void> {
    clearError();
    await this.app.commands.execute(id);
  }

  private async reloadCurrent(): Promise<void> {
    if (this.app.dirty && !window.confirm("Discard unsaved text and reload this note from disk?")) {
      return;
    }
    await this.app.reloadFromDisk();
  }

  private async refreshFiles(): Promise<void> {
    await this.app.vault.refresh();
    await this.app.metadataCache.refresh();
  }

  private installFileActions(): void {
    const tree = element("file-explorer-view").querySelector<HTMLElement>(".file-tree");
    if (!tree) { throw new Error("The file explorer has no tree."); }
    const update = (): void => {
      const native = canUseNativeFiles(this.app);
      tree.querySelectorAll<HTMLButtonElement>("[data-note-path]").forEach(button => {
        const file = this.app.vault.getFileByPath(button.dataset.notePath ?? "");
        const supported = file && this.app.workspace.viewTypeForExtension(file.extension);
        const external = Boolean(file && !supported && native);
        // An unavailable preview still has useful keyboard/context actions in the tree.
        button.disabled = button.dataset.vaultDisabled === "true" || !file;
        const unavailable = tree.dataset.filesSelectionMode !== "true" && !supported && !external;
        button.setAttribute("aria-disabled", String(unavailable));
        button.classList.toggle("is-unavailable", unavailable);
        button.dataset.nativeFileFallback = String(external);
        button.title = file ? file.path + (supported ? "" : external ? " (open in default app)" : " (enable a plugin that supports this file type; right-click for file actions)") : "File is no longer in this vault";
      });
    };
    new MutationObserver(update).observe(tree, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-vault-disabled","data-files-selection-mode"] });
    this.app.workspace.on("extensions-changed", update);
    this.app.vault.on("snapshot-changed", update);
    tree.addEventListener("click", event => {
      if (tree.dataset.filesSelectionMode === "true") return;
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button[data-note-path]") : null;
      if (!button || !tree.contains(button)) return;
      const file = this.app.vault.getFileByPath(button.dataset.notePath ?? "");
      if (!file || button.dataset.vaultDisabled === "true" || !this.app.core.isEnabled("file-explorer") || this.app.changingVault || this.app.workspace.isChangingFiles
        || !this.app.workspace.viewTypeForExtension(file.extension) && !canUseNativeFiles(this.app)) {
        event.preventDefault(); event.stopImmediatePropagation();
        if (file && button.dataset.vaultDisabled !== "true" && this.app.core.isEnabled("file-explorer") && !this.app.changingVault && !this.app.workspace.isChangingFiles) new Notice("Enable a compatible view plugin to open this file type.");
      }
    }, true);
    tree.addEventListener("contextmenu", event => {
      if (!this.app.core.isEnabled("file-explorer") || this.app.changingVault || this.app.workspace.isChangingFiles) { return; }
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-note-path], [data-folder-path]") : null;
      event.preventDefault();
      try {
        const origin = captureFileMenuSource(this.app, tree, this.app.workspace.getMostRecentLeaf() ?? undefined);
        if (origin.current()) this.app.fileManager.openContextMenu(target?.dataset.notePath ?? target?.dataset.folderPath ?? this.app.vault.getRoot().path, event, origin);
      }
      catch (error) { reportError(error); }
    }, { capture: true });
    tree.addEventListener("keydown", event => {
      if (event.defaultPrevented || event.target !== tree || event.ctrlKey || event.metaKey || event.altKey || event.isComposing || event.keyCode === 229
        || !(event.key === "ContextMenu" || event.key === "F10" && event.shiftKey)) return;
      const origin = captureFileMenuSource(this.app, tree, this.app.workspace.getMostRecentLeaf() ?? undefined);
      if (!origin.current() || this.app.workspace.isChangingFiles) return;
      event.preventDefault(); const box = tree.getBoundingClientRect();
      this.app.fileManager.openContextMenu(this.app.vault.getRoot().path, new MouseEvent("contextmenu", { clientX: box.left, clientY: box.top }), origin);
    });
    update();
  }

  private onPickerKeyDown(event: KeyboardEvent): void {
    if (!this.picker.open || event.defaultPrevented || event.isComposing) { return; }
    if (event.key === "Tab" && this.picker.dataset.picker === "commands") { event.preventDefault(); return; }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      this.selection += event.key === "ArrowDown" ? 1 : -1;
      if (this.visible.length) { this.selection = (this.selection + this.visible.length) % this.visible.length; }
      this.renderSelection();
    } else if (event.key === "Enter") {
      event.preventDefault();
      const create = event.shiftKey && !event.altKey && (!event.ctrlKey && !event.metaKey || Keymap.isModifier(event, "Mod") && !(event.ctrlKey && event.metaKey));
      if (create && this.picker.dataset.picker === "files") {
        const query = this.input.value;
        this.picker.close();
        this.createSwitcherNote(query, Keymap.isModEvent(event)).catch(reportError);
      } else {
        this.choose(this.selection, this.picker.dataset.picker === "files" ? Keymap.isModEvent(event) : event.ctrlKey).catch(reportError);
      }
    }
  }

  openPicker(kind: PickerKind): void {
    const doc = ownerDoc(null);
    if (!doc.defaultView || doc.defaultView.closed || !doc.body.isConnected) { throw new Error("The picker's source window is no longer available."); }
    this.closeDialogs();
    if (this.picker.open) { this.picker.close(); }
    if (this.picker.ownerDocument !== doc) { (doc.getElementById("desktop-overlays") ?? doc.body).appendChild(this.picker); }
    this.picker.dataset.picker = kind;
    this.caption.textContent = kind === "files" ? "Quick switcher" : kind === "pane" ? "Pane options" : "Command palette";
    this.input.placeholder = kind === "files" ? "Type the name of a file..." : "Type a command...";
    this.input.setAttribute("aria-label", this.caption.textContent);
    this.input.value = "";
    renderPickerInstructions(this.instructions, kind);
    this.selection = 0;
    if (kind === "files") { this.app.metadataCache.updateOpenDocuments(); }
    const paneCommands = new Set(["workspace:print", "workspace:export-pdf", "workspace:split-vertical", "workspace:split-horizontal", "workspace:toggle-pin", "workspace:save-file", "workspace:reload-file", "markdown:toggle-preview", "workspace:close", "workspace:popout-tab", "workspace:return-window", "workspace:close-window", "workspace:link-pane-tabs", "workspace:unlink-tab", "file-explorer:rename-file", "file-explorer:move-file", "file-explorer:trash-file", "workspace:move-tab-left", "workspace:move-tab-right", "workspace:move-tab-to-previous-pane", "workspace:move-tab-to-next-pane", ...dockActions.map(action => "workspace:" + action.id.replace(/^to-/, "move-tab-to-").replace(/^dock-/, "dock-tab-"))]);
    for (const { id } of tabCloseCommands) { paneCommands.add(id); }
    paneCommands.add("workspace:toggle-stacked-tabs");
    const vault = this.app.vault, root = vault.rootPath, owner = kind === "files" ? null : vault.getAdapterOwner(), leaf = kind === "files" ? null : this.app.workspace.activeLeaf, view = leaf?.view;
    const sourceEditor = kind === "files" ? null : this.app.workspace.activeEditor, sourceState = sourceEditor?.editor.cm.state, sourceFile = sourceEditor?.file, sourcePath = sourceFile?.path;
    this.items = kind === "files"
      ? this.switcherItems()
      : this.app.commands.status().filter(command => command.enabled && (kind !== "pane" || paneCommands.has(command.id))).flatMap(command => {
        const registered = this.app.commands.commands[command.id], editor = sourceEditor;
        if (!registered) { return []; }
        const commandCurrent = commandChoiceUnchanged(registered);
        const current = (): boolean => this.app.vault === vault && vault.rootPath === root && vault.getAdapterOwner() === owner && !this.app.changingVault && this.app.workspace.activeLeaf === leaf
          && leaf?.view === view && commandCurrent() && this.app.commands.commands[command.id] === registered && Boolean(doc.defaultView && !doc.defaultView.closed)
          && (kind !== "commands" || this.app.core.isEnabled("command-palette"))
          && this.app.workspace.activeEditor === editor && (!editor || editor.file === sourceFile && sourceFile?.path === sourcePath && (!sourcePath || vault.getFileByPath(sourcePath) === sourceFile)
            && editor.editor.cm.state.doc === sourceState?.doc && editor.editor.cm.state.selection === sourceState?.selection);
        return [{ id: command.id, name: command.name, detail: pickerShortcutLabels(this.app.hotkeyManager, command.id).join(" / "), action: async () => {
          if (!current()) { throw new Error("This command result belongs to a changed context. Open the palette again."); }
          if (kind === "commands" && root) { rememberCommandChoice(this.app, command.id); }
          if (!current()) { throw new Error("The command context changed before execution. Open the palette again."); }
          await this.app.commands.execute(command.id, { command: registered, current });
        } }];
      });
    if (kind === "commands") {
      const pinned = this.app.core.state("command-palette").settings.pinned;
      this.items = commandPaletteOrder(this.items, pinned, root ? this.app.loadLocalStorage("recent-commands") : null);
      this.items.forEach(item => { item.pinned = Array.isArray(pinned) && pinned.includes(item.id); });
    }
    this.renderResults();
    this.picker.showModal();
    this.input.focus();
  }

  private switcherItems(): PickerItem[] {
    const root = this.app.vault.rootPath;
    if (!root || this.app.changingVault || !this.app.core.isEnabled("switcher")) { throw new Error("Open a vault with Quick switcher enabled before searching files."); }
    const options = switcherOptions(this.app);
    const recent = new Map(this.app.workspace.getRecentFiles({
      showImages: options.showAttachments, showNonImageAttachments: options.showAttachments,
    }).map((path, index) => [path, index]));
    const items = this.app.vault.getFiles()
      .filter(file => switcherAccepts(file, options, this.app.workspace))
      .flatMap<PickerItem>(file => {
        const open = async (newTab: PaneType, alias?: string): Promise<void> => this.app.core.run(async () => {
          if (root !== this.app.vault.rootPath || this.app.changingVault || !this.app.core.isEnabled("switcher") ||
            this.app.vault.getFileByPath(file.path) !== file || !switcherAccepts(file, switcherOptions(this.app), this.app.workspace)) {
            throw new Error("This Quick switcher result is no longer available. Open Quick switcher again.");
          }
          this.app.metadataCache.updateOpenDocuments();
          if (alias !== undefined && !parseFrontMatterAliases(this.app.metadataCache.getFileCache(file)?.frontmatter)?.includes(alias)) {
            throw new Error("This alias changed. Search again to open its current note.");
          }
          await this.app.openFile(file.path, newTab === true ? "tab" : newTab, { active: true });
        });
        const item: PickerItem = { id: file.path, path: file.path, name: file.basename, detail: file.path, recent: recent.get(file.path), downranked: this.app.metadataCache.isUserIgnored(file.path), action: newTab => open(newTab) };
        const aliases = [...new Set(parseFrontMatterAliases(this.app.metadataCache.getFileCache(file)?.frontmatter) ?? [])];
        return [item, ...aliases.map<PickerItem>(alias => ({
          ...item, id: JSON.stringify(["alias", file.path, alias]), name: alias, alias, recent: undefined, action: newTab => open(newTab, alias),
        }))];
      });
    const bookmarks = this.app.core.getEnabledPluginById("bookmarks");
    if (bookmarks instanceof Bookmarks && !bookmarks.busy) {
      const version = bookmarks.version, groups = new Map<string, string>();
      for (const { item, address } of bookmarks.entries()) {
        const parent = groups.get(address.slice(0, -1).join(".")) ?? "";
        const name = parent + bookmarks.getItemTitle(item), bookmark = address.join(".");
        if (item.type === "group") { groups.set(bookmark, name + "/"); continue; }
        const target = typeof item.path === "string" ? this.app.vault.getAbstractFileByPath(item.path) : null;
        if (item.type === "file" && !item.subpath && (!(target instanceof TFile) || !switcherAccepts(target, options, this.app.workspace))) { continue; }
        const snapshot = JSON.stringify(item);
        const detail = item.type === "file" ? String(item.path) + (typeof item.subpath === "string" ? item.subpath : "")
          : item.type === "folder" ? String(item.path) : item.type === "search" ? String(item.query) : item.type === "url" ? String(item.url) : item.type;
        items.push({
          id: JSON.stringify(["bookmark", bookmark, version]), name, detail, bookmark,
          action: newTab => this.app.core.run(async () => {
            if (root !== this.app.vault.rootPath || this.app.changingVault || !this.app.core.isEnabled("switcher") ||
              this.app.core.getEnabledPluginById("bookmarks") !== bookmarks || bookmarks.busy || bookmarks.version !== version ||
              !bookmarks.getBookmarks().includes(item) || JSON.stringify(item) !== snapshot ||
              typeof item.path === "string" && this.app.vault.getAbstractFileByPath(item.path) !== target ||
              item.type === "file" && !item.subpath && (!(target instanceof TFile) || !switcherAccepts(target, switcherOptions(this.app), this.app.workspace))) {
              throw new Error("This bookmark result changed or is no longer available. Open Quick switcher again.");
            }
            await bookmarks.openBookmark(item, newTab);
          }),
        });
      }
    }
    if (!options.showExistingOnly) {
      const seen = new Set<string>();
      for (const source of this.app.vault.getMarkdownFiles()) {
        for (const reference of this.app.metadataCache.getDocument(source.path)?.outgoing ?? []) {
          if (reference.destination) { continue; }
          const id = reference.link.link;
          if (seen.has(id)) { continue; }
          seen.add(id);
          items.push({
            id, name: reference.link.link, detail: "Unresolved link in " + source.path, unresolved: reference.link.link,
            action: newTab => this.createSwitcherNote(parseLinktext(reference.link.link, reference.link.kind === "markdown" || reference.link.kind === "reference").path, newTab, source.path, true),
          });
        }
      }
    }
    return items;
  }

  private refreshSwitcher(): void {
    if (!this.picker.open || this.picker.dataset.picker !== "files") { return; }
    if (!this.app.core.isEnabled("switcher") || this.app.changingVault) { this.picker.close(); return; }
    try {
      const selected = this.visible[this.selection]?.id;
      this.items = this.switcherItems();
      this.renderResults(selected);
    } catch (error) {
      this.picker.close();
      reportError(error);
    }
  }

  private renderResults(selectedId?: string): void {
    const query = this.input.value.trim();
    const files = this.picker.dataset.picker === "files";
    const commands = this.picker.dataset.picker === "commands";
    if (!files) {
      for (const item of this.items) { item.detail = pickerShortcutLabels(this.app.hotkeyManager, item.id).join(" / "); }
    }
    if (files) {
      this.visible = rankSwitcherItems(this.items, this.input.value).map(({ item, match, nameOffset }) => ({ ...item, switcherMatch: match ?? undefined, switcherNameOffset: nameOffset }));
    } else if (commands) {
      this.visible = commandMatches(this.items, query).slice(0, 100).map(({ item, match }) => {
        item.commandMatches = match.matches; return item;
      });
    } else {
      const recentOnly = this.picker.dataset.picker === "files" && !query;
      const scored = this.items.filter(item => recentOnly ? item.recent !== undefined && !item.downranked : query.length > 0 || item.alias === undefined && item.bookmark === undefined)
        .map((item, index) => ({ item, index, score: recentOnly ? item.recent ?? null : matchScore(item.alias === undefined && item.bookmark === undefined ? `${item.name} ${item.detail}` : item.name, this.input.value) }))
        .filter((entry): entry is { item: PickerItem; index: number; score: number } => entry.score !== null);
      scored.sort((a, b) => Number(Boolean(a.item.downranked)) - Number(Boolean(b.item.downranked)) || a.score - b.score || a.index - b.index);
      this.visible = scored.slice(0, 100).map(entry => entry.item);
    }
    if (!this.visible.length && query && this.picker.dataset.picker === "files") {
      this.visible.push({
        id: query, name: `Create "${query}"`, detail: "New Markdown note", create: true,
        action: newTab => this.createSwitcherNote(query, newTab),
      });
    }
    this.results.replaceChildren();
    if (!this.visible.length) {
      const empty = document.createElement("div");
      empty.className = "suggestion-empty";
      empty.textContent = "No results found.";
      this.results.appendChild(empty);
      this.input.removeAttribute("aria-activedescendant");
      return;
    }
    if (selectedId !== undefined) { this.selection = Math.max(0, this.visible.findIndex(item => item.id === selectedId)); }
    this.selection = Math.min(this.selection, this.visible.length - 1);
    this.visible.forEach((item, index) => {
      const row = document.createElement("button");
      row.type = "button";
      row.tabIndex = -1;
      row.className = "suggestion-item";
      row.classList.toggle("is-downranked", item.downranked === true);
      row.id = `desktop-suggestion-${index}`;
      row.setAttribute("role", "option");
      if (this.picker.dataset.picker === "files") {
        if (item.create) {
          row.dataset.switcherCreate = item.id;
        } else if (item.unresolved !== undefined) {
          row.dataset.switcherUnresolved = item.unresolved;
        } else if (item.bookmark !== undefined) {
          row.dataset.switcherBookmark = item.bookmark;
        } else {
          row.dataset.switcherPath = item.path ?? item.id;
          if (item.alias !== undefined) { row.dataset.switcherAlias = item.alias; }
        }
      } else {
        row.dataset.commandId = item.id;
        if (item.pinned) {
          row.dataset.pinned = "true";
        }
      }
      const name = document.createElement("span");
      name.className = "suggestion-title";
      name.title = item.name;
      const ordinary = item.alias === undefined && item.bookmark === undefined;
      const ranges = commands ? item.commandMatches ?? [] : files ? item.switcherMatch?.matches ?? [] : pickerMatchRanges(ordinary ? `${item.name} ${item.detail}` : item.name, query);
      const colon = commands ? item.name.indexOf(": ") : -1;
      if (colon >= 0) {
        const prefix = document.createElement("span"); prefix.className = "suggestion-prefix";
        appendPickerText(prefix, item.name.slice(0, colon + 2), ranges); name.append(prefix);
        appendPickerText(name, item.name.slice(colon + 2), ranges, colon + 2);
      } else { appendPickerText(name, item.name, ranges, files ? item.switcherNameOffset ?? 0 : 0); }
      const detail = document.createElement("span");
      detail.className = "suggestion-note";
      detail.title = item.detail;
      if (files) { appendPickerText(detail, item.detail, item.path && ordinary ? ranges : []); }
      else {
        detail.classList.add("suggestion-hotkeys");
        let shortcutOffset = item.name.length + 1;
        for (const label of pickerShortcutLabels(this.app.hotkeyManager, item.id)) {
          const key = document.createElement("kbd");
          key.className = "suggestion-hotkey";
          appendPickerText(key, label, ranges, shortcutOffset);
          detail.appendChild(key);
          shortcutOffset += label.length + 3;
        }
      }
      row.append(name, detail);
      if (item.alias !== undefined) {
        const alias = document.createElement("span");
        alias.className = "suggestion-note";
        alias.textContent = "Alias";
        row.appendChild(alias);
      }
      if (item.bookmark !== undefined) {
        const bookmark = document.createElement("span");
        bookmark.className = "suggestion-note";
        bookmark.textContent = "Bookmark";
        row.appendChild(bookmark);
      }
      if (item.pinned) {
        const pinned = document.createElement("span");
        pinned.className = "suggestion-note";
        if (commands) { pinned.classList.add("suggestion-flair"); pinned.setAttribute("aria-label", "Pinned"); pinned.append(icon("pin")); }
        else { pinned.textContent = "Pinned"; }
        row.appendChild(pinned);
      }
      const owned = (): boolean => this.picker.open && row.isConnected && row.parentElement === this.results && this.visible[index] === item;
      row.addEventListener("mousedown", event => { if (event.button === 0 || files && event.button === 1) { event.preventDefault(); } });
      row.addEventListener("pointermove", () => { if (owned()) { this.selection = index; this.renderSelection(false); } });
      row.addEventListener("click", event => { if (owned()) { this.choose(index, files ? Keymap.isModEvent(event) : event.ctrlKey).catch(reportError); } });
      if (files) { row.addEventListener("auxclick", event => { if (event.button === 1 && owned()) { event.preventDefault(); this.choose(index, Keymap.isModEvent(event)).catch(reportError); } }); }
      this.results.appendChild(row);
    });
    this.renderSelection();
  }

  private async createSwitcherNote(query: string, newTab: PaneType, sourcePath = this.app.workspace.getActiveFile()?.path ?? "", linked = false): Promise<void> {
    const root = this.app.vault.rootPath;
    await this.app.core.run(async () => {
      await this.app.saveAll();
      await this.app.vault.refresh();
      if (root !== this.app.vault.rootPath) { throw new Error("The vault changed before creating this note."); }
      const path = this.app.fileManager.getNewNotePath(query, sourcePath, linked);
      const existing = this.app.vault.getMarkdownFiles().find(file => file.path.toLocaleLowerCase() === path.toLocaleLowerCase());
      if (!existing) {
        await this.app.vault.create(path, "");
      }
      await this.app.openFile(existing?.path ?? path, newTab === true ? "tab" : newTab, { active: true });
    });
  }

  private renderSelection(scroll = true): void {
    [...this.results.children].forEach((row, index) => {
      row.classList.toggle("is-selected", index === this.selection);
      row.setAttribute("aria-selected", String(index === this.selection));
    });
    const selected = this.results.children[this.selection];
    if (selected) {
      this.input.setAttribute("aria-activedescendant", selected.id);
      if (scroll) {
        selected.scrollIntoView({ block: "nearest" });
      }
    }
  }

  private async choose(index: number, newTab: PaneType): Promise<void> {
    if (!this.picker.open) { return; }
    const item = this.visible[index];
    if (!item) {
      return;
    }
    this.picker.close();
    clearError();
    await item.action(newTab);
  }

  closeDialogs(except?: HTMLDialogElement): void {
    Menu.dismiss();
    document.querySelectorAll<HTMLDialogElement>("dialog[open]").forEach(dialog => { if (dialog !== except) { dialog.close(); } });
  }

  openDialog(id: string, focusId?: string): void {
    const dialog = element(id);
    if (!(dialog instanceof HTMLDialogElement)) {
      throw new Error(`Not a desktop dialog: ${id}`);
    }
    this.closeDialogs(dialog);
    if (!dialog.open) { dialog.showModal(); }
    if (focusId) {
      const input = element(focusId);
      input.focus();
      if (input instanceof HTMLInputElement) {
        input.select();
      }
    }
  }

  private onAppKeyDown(event: KeyboardEvent): void {
    if (event.key === "F2" && event.target instanceof Element && event.target.closest("[data-bookmark-address]")) { return; }
    if (event.key === "F2" && this.app.core.isEnabled("file-explorer") && !document.querySelector("dialog[open], .modal-container")) {
      event.preventDefault();
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-note-path]") : null;
      const file = target ? this.app.vault.getFileByPath(target.dataset.notePath ?? "") : this.app.workspace.getActiveFile();
      if (file) { this.app.fileManager.editDialog("rename", file); }
      return;
    }
    if (event.ctrlKey && !event.altKey && !event.shiftKey && (event.key === "Tab" || event.key === "PageDown")) {
      event.preventDefault();
      this.cycleTab(1);
    } else if (event.ctrlKey && !event.altKey && !event.shiftKey && event.key === "PageUp") {
      event.preventDefault();
      this.cycleTab(-1);
    } else if (event.ctrlKey && event.shiftKey && !event.altKey && event.key === "Tab") {
      event.preventDefault();
      this.cycleTab(-1);
    }
  }
  private cycleTab(direction: number): void {
    const tabs = this.app.workspace.activeLeaf.parent;
    const index = (tabs.currentTab + direction + tabs.children.length) % tabs.children.length;
    this.app.workspace.activateLeaf(tabs.children[index]).catch(reportError);
  }

  private installSidebarResize(side: "left" | "right"): void {
    const handle = element(`${side}-sidebar-resizer`);
    const dock = side === "left" ? this.app.workspace.leftSplit : this.app.workspace.rightSplit;
    handle.addEventListener("pointerdown", event => {
      if (!(event instanceof PointerEvent)) {
        return;
      }
      event.preventDefault();
      handle.setPointerCapture(event.pointerId);
      const start = event.clientX;
      const width = dock.width;
      const move = (current: PointerEvent): void => {
        const other = side === "left" ? this.app.workspace.rightSplit : this.app.workspace.leftSplit;
        const available = window.innerWidth - 44 - (other.collapsed ? 0 : other.width) - 240;
        const next = width + (current.clientX - start) * (side === "left" ? 1 : -1);
        dock.setWidth(Math.min(Math.max(160, available), next), false);
      };
      const stop = (): void => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", stop);
        handle.removeEventListener("pointercancel", stop);
        dock.setWidth(dock.width);
        this.app.workspace.trigger("resize");
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", stop);
      handle.addEventListener("pointercancel", stop);
    });
  }

  private getWordCounter(): WordCountController { return this.wordCounter ??= new WordCountController(this.app); }
  private updateWordCount(view = this.app.workspace.getActiveViewOfType(MarkdownView), text = view?.file ? view.editor.getValue() : "", cache?: CachedMetadata): void {
    if (!view?.file || !this.app.core.isEnabled("word-count")) { this.wordCounter?.reset(); element("editor-statistics").textContent = ""; return; }
    const document = this.app.metadataCache.getDocument(view.file.path);
    const metadata = cache ?? (document?.text === text ? document.cache : parseMarkdown(text));
    const selection = view.getMode() === "source" ? view.editor.getSelection() : "";
    // The retained UI counts rendered Reading selections as the whole source note.
    const counted = selection || text.slice(metadata.frontmatterPosition?.end.offset ?? 0);
    const { words, characters } = this.getWordCounter().updateCount(counted, Boolean(selection), view.file.path);
    element("editor-statistics").textContent = `${words} ${words === 1 ? "word" : "words"}   ${characters} ${characters === 1 ? "character" : "characters"}`;
  }

  updateEditorChrome(): void {
    this.autosave.update();
    this.app.attachments.update();
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    const text = view?.file ? view.editor.getValue() : "";
    const document = view?.file ? this.app.metadataCache.getDocument(view.file.path) : null;
    const cache = document?.text === text ? document.cache : parseMarkdown(text);
    this.updateWordCount(view, text, cache);
    if (!this.app.core.isEnabled("outline")) {
      this.outlineEvents?.abort();
      element("outline-content").replaceChildren();
      this.lastOutline = "";
      this.outlineFile = "";
      this.foldedHeadings.clear();
      return;
    }
    if (this.outlineRoot !== this.app.vault.rootPath && this.app.workspace.layoutReady && !this.app.changingVault && !this.app.workspace.isChangingLayout) {
      const options = outlineState(this.app.workspace.getViewOptions("outline-sidebar"));
      this.outlineRoot = this.app.vault.rootPath;
      this.outlineSearchShown = options.showSearch; this.outlineQuery = options.searchQuery; this.outlineFollowCursor = options.followCursor;
      this.outlineFilter.value = this.outlineQuery; this.outlineFilter.hidden = !this.outlineSearchShown;
      setToolbarToggleState(this.outlineButtons.get("filter")!, this.outlineSearchShown);
      setToolbarToggleState(this.outlineButtons.get("follow-cursor")!, this.outlineFollowCursor);
      this.filteredOutlineFolds.clear(); this.lastOutline = "";
    }
    const file = `${this.app.vault.rootPath ?? ""}\0${view?.file?.path ?? ""}`;
    if (file !== this.outlineFile) {
      this.outlineFile = file;
      this.foldedHeadings.clear();
    }
    const signature = `${file}\0${text}`;
    if (signature !== this.lastOutline) {
      this.lastOutline = signature;
      this.renderOutline(view, text, cache.headings);
    }
    let line = view?.editor.getCursor().line ?? -1;
    if (view?.getMode() === "preview") {
      const top = view.contentEl.getBoundingClientRect().top + 32;
      const headings = [...view.previewEl.querySelectorAll<HTMLElement>("h1[data-source-line],h2[data-source-line],h3[data-source-line],h4[data-source-line],h5[data-source-line],h6[data-source-line]")];
      const visible = headings.findLast(heading => heading.getBoundingClientRect().top <= top) ?? headings[0];
      line = visible ? Number(visible.dataset.sourceLine) : -1;
    }
    const active = cache.headings.findLast(heading => heading.position.start.line <= line)?.position.start.line;
    for (const button of element("outline-content").querySelectorAll<HTMLButtonElement>(".outline-heading")) {
      const current = Number(button.dataset.outlineLine) === active;
      button.classList.toggle("is-active", current);
      if (current) {
        button.setAttribute("aria-current", "location");
        if (this.outlineFollowCursor && !button.closest("[hidden]")) { button.scrollIntoView({ block: "nearest" }); }
      }
      else { button.removeAttribute("aria-current"); }
    }
  }

  private installOutlineControls(): void {
    this.outlineShell.className = "sidebar-outline";
    this.outlineControls.className = "outline-controls navigation-controls";
    this.outlineControls.setAttribute("role", "group"); this.outlineControls.setAttribute("aria-label", "Outline controls");
    for (const action of outlineToolbarActions) {
      const button = iconButton(action.icon, action.label, () => this.outlineAction(action.id));
      button.dataset.outlineAction = action.id === "collapse" ? "collapse-all" : action.id;
      this.outlineButtons.set(action.id, button); this.outlineControls.append(button);
    }
    setToolbarToggleState(this.outlineButtons.get("filter")!, false);
    setToolbarToggleState(this.outlineButtons.get("follow-cursor")!, false);
    this.outlineFilter.type = "search"; this.outlineFilter.maxLength = 1024;
    this.outlineFilter.placeholder = "Filter headings…"; this.outlineFilter.hidden = true;
    this.outlineFilter.dataset.sidebarOutlineSearch = "true"; this.outlineFilter.setAttribute("aria-label", "Filter outline headings");
    this.outlineFilter.addEventListener("input", () => {
      this.outlineQuery = this.outlineFilter.value; this.filteredOutlineFolds.clear(); this.saveOutlinePreferences(); this.lastOutline = ""; this.updateEditorChrome();
    });
    this.outlineFilter.addEventListener("keydown", event => {
      if (event.key !== "Escape" || event.isComposing) { return; }
      event.preventDefault(); event.stopPropagation(); this.outlineQuery = ""; this.outlineFilter.value = "";
      this.outlineSearchShown = false; this.outlineFilter.hidden = true; this.filteredOutlineFolds.clear();
      setToolbarToggleState(this.outlineButtons.get("filter")!, false);
      this.saveOutlinePreferences(); this.lastOutline = ""; this.updateEditorChrome(); this.outlineButtons.get("filter")!.focus();
    });
    this.outlineShell.append(this.outlineControls, this.outlineFilter, this.outlineBody);
  }

  private outlineAction(action: string): void {
    if (!this.app.core.isEnabled("outline") || this.app.changingVault || this.app.core.busy || this.app.workspace.isChangingLayout || this.app.workspace.isChangingFiles) { return; }
    if (action === "filter") {
      this.outlineSearchShown = !this.outlineSearchShown;
      if (!this.outlineSearchShown) { this.outlineQuery = ""; this.outlineFilter.value = ""; }
      this.filteredOutlineFolds.clear(); this.outlineFilter.hidden = !this.outlineSearchShown;
      setToolbarToggleState(this.outlineButtons.get("filter")!, this.outlineSearchShown);
      this.saveOutlinePreferences(); this.lastOutline = ""; this.updateEditorChrome();
      if (this.outlineSearchShown) { this.outlineFilter.focus(); }
    } else if (action === "follow-cursor") {
      this.outlineFollowCursor = !this.outlineFollowCursor;
      this.saveOutlinePreferences(); setToolbarToggleState(this.outlineButtons.get("follow-cursor")!, this.outlineFollowCursor); this.updateEditorChrome();
    } else { this.outlineFoldAll?.(action === "expand" ? false : action === "collapse-all" ? true : undefined); }
  }

  private outlinePaneMenu(menu: Menu, ownerCurrent: () => boolean): void {
    const vault = this.app.vault, root = vault.rootPath, vaultRoot = vault.getRoot();
    const current = (): boolean => ownerCurrent() && this.app.vault === vault && root === vault.rootPath && vault.getRoot() === vaultRoot && this.app.core.isEnabled("outline")
      && !this.app.changingVault && !this.app.core.busy && !this.app.workspace.isChangingLayout && !this.app.workspace.isChangingFiles;
    for (const [id, label, glyph, checked] of [
      ["filter", "Filter headings", "search", this.outlineSearchShown],
      ["follow-cursor", "Follow cursor", "gallery-vertical", this.outlineFollowCursor],
      ["collapse-all", "Collapse all headings", "chevrons-down-up", null],
      ["expand", "Expand all headings", "chevrons-up-down", null],
    ] as const) {
      menu.addItem(item => {
        item.setTitle(label).setIcon(glyph).setSection("view").setChecked(checked).setDisabled(!current()).onClick(() => {
          if (!current()) { throw new Error("This Outline menu belongs to an inactive vault. Open it again."); }
          this.outlineAction(id);
        });
        item.dom.dataset.sidebarOutlineAction = id;
      });
    }
  }

  private saveOutlinePreferences(): void {
    if (!this.app.vault.rootPath || this.app.changingVault || this.app.workspace.isChangingLayout) { return; }
    this.app.workspace.setViewOptions("outline-sidebar", { ...this.app.workspace.getViewOptions("outline-sidebar"), showSearch: this.outlineSearchShown, searchQuery: this.outlineQuery, followCursor: this.outlineFollowCursor });
  }

  private renderOutline(view: MarkdownView | null, text: string, headings: readonly HeadingCache[]): void {
    this.outlineEvents?.abort();
    this.outlineEvents = new AbortController();
    const { signal } = this.outlineEvents;
    const outline = element("outline-content");
    if (!this.outlineShell.isConnected) { outline.replaceChildren(this.outlineShell); }
    this.outlineBody.replaceChildren(); this.outlineFoldAll = null;
    for (const button of this.outlineButtons.values()) { button.disabled = !view?.file; }
    this.outlineButtons.get("collapse")!.disabled = true;
    const nodes = outlineNodes(headings, this.outlineSearchShown ? this.outlineQuery : "");
    if (!nodes.some(node => node.visible)) {
      const empty = document.createElement("p");
      empty.className = "empty-outline";
      empty.textContent = view?.file ? headings.length ? "No matching headings." : "No headings found." : "Open a note to see its outline.";
      this.outlineBody.appendChild(empty);
      return;
    }
    const tree = document.createElement("ul");
    tree.className = "outline-tree";
    const entries: OutlineEntry[] = [];
    const parents: OutlineEntry[] = [];
    const folds = this.outlineSearchShown && this.outlineQuery.trim() ? this.filteredOutlineFolds : this.foldedHeadings;
    const updateFoldButton = (): void => {
      const parents = entries.filter(entry => entry.children.childElementCount);
      const collapsed = parents.length > 0 && parents.every(entry => entry.children.hidden);
      const button = this.outlineButtons.get("collapse")!;
      setFoldButtonState(button, collapsed, "headings"); button.disabled = !parents.length;
      button.dataset.outlineAction = collapsed ? "expand-all" : "collapse-all";
    };
    const fold = (entry: OutlineEntry, collapsed: boolean): void => {
      if (!entry.children.childElementCount) { return; }
      entry.children.hidden = collapsed;
      entry.toggle.setAttribute("aria-expanded", String(!collapsed));
      entry.toggle.classList.toggle("is-collapsed", collapsed);
      if (collapsed) { folds.add(entry.key); }
      else { folds.delete(entry.key); }
      updateFoldButton();
    };
    this.outlineFoldAll = collapsed => {
      const parents = entries.filter(entry => entry.children.childElementCount);
      const collapse = collapsed ?? parents.some(entry => !entry.children.hidden); parents.forEach(entry => fold(entry, collapse));
    };
    this.outlineBody.append(tree);
    const root = this.app.vault.rootPath;
    const path = view?.file?.path;
    for (const node of nodes) {
      if (!node.visible) { continue; }
      const heading = node.heading;
      while (parents.length && parents.at(-1)!.level >= heading.level) { parents.pop(); }
      const parent = parents.at(-1);
      const key = node.key;
      const item = document.createElement("li");
      const row = document.createElement("div");
      row.className = "outline-row";
      const children = document.createElement("ul");
      children.className = "outline-tree";
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "outline-collapse clickable-icon";
      toggle.dataset.outlineFold = String(heading.position.start.line);
      toggle.setAttribute("aria-label", "Toggle child headings: " + outlineLabel(heading.heading));
      toggle.style.visibility = "hidden";
      toggle.disabled = true;
      toggle.append(icon("chevron-down"));
      const button = document.createElement("button");
      button.type = "button";
      button.className = "outline-heading";
      button.dataset.outlineLine = String(heading.position.start.line);
      button.textContent = outlineLabel(heading.heading);
      button.addEventListener("click", () => {
        this.app.core.run(() => {
          const active = this.app.workspace.getActiveViewOfType(MarkdownView);
          if (root !== this.app.vault.rootPath || !active || active.file?.path !== path || active.editor.getValue() !== text) {
            throw new Error("The outline's note changed. Select a heading from the refreshed outline.");
          }
          active.revealLine(heading.position.start.line);
        }).catch(reportError);
      }, { signal });
      row.append(toggle, button);
      item.append(row, children);
      (parent?.children ?? tree).append(item);
      const entry = { key, level: heading.level, children, toggle };
      entries.push(entry);
      parents.push(entry);
      toggle.addEventListener("click", () => fold(entry, !children.hidden), { signal });
      if (parent) {
        parent.toggle.style.visibility = "";
        parent.toggle.disabled = false;
        fold(parent, folds.has(parent.key));
      }
    }
    const keys = new Set(nodes.map(node => node.key));
    for (const key of this.foldedHeadings) { if (!keys.has(key)) { this.foldedHeadings.delete(key); } }
    updateFoldButton();
  }
}
