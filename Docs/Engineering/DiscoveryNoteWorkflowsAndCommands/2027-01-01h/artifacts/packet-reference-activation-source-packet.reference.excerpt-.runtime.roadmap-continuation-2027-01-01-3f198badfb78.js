const xA = class extends Aa {
  constructor(e, i) {
    super(e);
    this.emptyStateText = Ba.labelNoNoteCreateNew();
    this.shouldShowNonFileBookmarks = true;
    this.allowCreateNewFile = true;
    this.shouldShowUnresolved = !i.showExistingOnly, this.shouldShowNonImageAttachments = i.showAttachments, this.shouldShowImages = i.showAttachments, this.shouldShowAllTypes = i.showAllFileTypes, this.setPlaceholder(Ba.promptTypeFileName()), this.setInstructions([{ command: Jt ? "\u2318 \u21B5" : "ctrl \u21B5", purpose: Ba.instructionOpenInNewTab() }, { command: Jt ? "\u2318 \u2325 \u21B5" : "ctrl alt \u21B5", purpose: Ba.instructionOpenToTheRight() }, { command: "shift \u21B5", purpose: Ba.instructionCreate() }]);
    let { scope: r } = this;
    r.register(["Shift"], "Enter", (n) => (this.selectSuggestion(null, n), false)), r.register(["Mod", "Shift"], "Enter", (n) => (this.selectSuggestion(null, n), false)), r.register(null, "Enter", (n) => (this.selectActiveSuggestion(n), false));
  }
  onChooseSuggestion(e, i) {
    let r = X.isModEvent(i), n = "", a = this.app.workspace.getActiveFile();
    a && !rr(a.path) && (n = a.path), e ? e.type === "file" || e.type === "alias" ? this.app.workspace.getLeaf(r).openFile(e.file, { active: true }) : e.type === "unresolved" ? this.app.workspace.getLeaf(r).openLinkText(e.linktext, n, { active: true }) : e.type === "bookmark" && this.app.internalPlugins.getEnabledPluginById("bookmarks")?.openBookmark(e.item, r) : this.app.workspace.openLinkText(this.inputEl.value, n, r, { active: true });
  }
};
