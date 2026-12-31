import { filesMainConfiguration } from "./files-main-config.mjs";
// Synthetic acceptance driver port. See compatibility-driver-manifest.json for exact declared changes.
import { presentationStructureLayoutDependencies } from "../../../tools/presentation-structure-layout-dependencies.mjs";
import { groupsCrossPropertiesArrangeDependencies } from "../../../tools/groups-cross-properties-arrange-dependencies.mjs";
import { summariesTransfersBackgroundsDependencies } from "../../../tools/summaries-transfers-backgrounds-dependencies.mjs";
import { formulasFlowTablesDependencies } from "../../../tools/formulas-flow-tables-dependencies.mjs";
import { filtersPositionFormattingDependencies } from "../../../tools/filters-position-formatting-dependencies.mjs";
import { configMultilineExportDependencies } from "../../../tools/config-multiline-export-dependencies.mjs";
import { viewsScaleLinksDependencies } from "../../../tools/views-scale-links-dependencies.mjs";
import { navigationCreationDependencies } from "../../../tools/navigation-creation-dependencies.mjs";
import { editableDataDependencies } from "../../../tools/editable-data-dependencies.mjs";
import { expectErrors, createErrorLogAudit } from "../../../tools/error-log-audit.mjs";
import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { postNativeUserClose } from "../../../tools/native-window-close.mjs";

import { coreVerificationTargets } from "../../../tools/core-verification-targets.mjs";
import { appearanceVerificationPaths } from "../../../tools/appearance-scenarios.mjs";
import { appearanceResourceVerificationPaths } from "../../../tools/appearance-resource-scenarios.mjs";
import { appearanceThemeVerificationPaths } from "../../../tools/appearance-theme-scenarios.mjs";
const foregroundSmoke = process.argv.includes("--smoke-foreground") || process.env.SLOPSIDIAN_SMOKE_FOREGROUND === "1";
process.env.SLOPSIDIAN_SMOKE_FOREGROUND = foregroundSmoke ? "1" : "0";
const coreVerificationOnly = process.argv.includes("--verify-core");
const coreStatusOnly = process.argv.includes("--core-status");
const diagnosticsOnly = process.argv.includes("--diagnostics");
const dockingOnly = process.argv.includes("--docking");
const historyOnly = process.argv.includes("--history");
const groupsPopoutsOnly = process.argv.includes("--groups-popouts");
const nativeOsDragOnly = groupsPopoutsOnly && process.env.SLOPSIDIAN_GROUPS_POPOUTS_ONLY === "os-drag";
if (groupsPopoutsOnly && ![undefined, "", "barrier", "forced-close", "os-drag"].includes(process.env.SLOPSIDIAN_GROUPS_POPOUTS_ONLY)) { throw new Error("Unknown groups/popouts focus."); }
const tabMovementOnly = process.argv.includes("--tabs") || dockingOnly || historyOnly || groupsPopoutsOnly;
const paneResizeOnly = process.argv.includes("--pane-resize");
const discoveryPanesOnly = process.argv.includes("--discovery-panes");
const discoveryPanesProfile = discoveryPanesOnly ? "discovery-panes-" + Date.now() : null;
const bookmarksOnly = process.argv.includes("--bookmarks");
const bookmarksProfile = bookmarksOnly ? "bookmarks-" + Date.now() : null;
const backlinkPanesOnly = process.argv.includes("--backlink-panes");
const githubIndexUiOnly = process.argv.includes("--github-index-ui");
const nativeRecentsOnly = process.argv.includes("--native-recents");
const nativeRecentsProfile = nativeRecentsOnly ? "native-recents-" + Date.now() : null;
const originalFloatingOnly = process.argv.includes("--original-floating-import");
const originalFloatingProfile = originalFloatingOnly ? "original-floating-" + Date.now() : null;
const outlinePanesOnly = process.argv.includes("--outline-panes");
const searchPanesOnly = process.argv.includes("--search-panes");
const fileExplorerOnly = process.argv.includes("--file-explorer");
const folderOperationsOnly = process.argv.includes("--folder-operations");
const systemTrashOnly = process.argv.includes("--system-trash");
const workspaceStartupOnly = process.argv.includes("--workspace-startup");
const root = fileURLToPath(new URL("../../../", import.meta.url));
const throughLauncher = process.argv.includes("--launcher");
const community = process.argv.includes("--community");
const communitySettingsOnly = process.argv.includes("--community-settings");
const communityInstallOnly = process.argv.includes("--community-install");
const propertiesOnly = process.argv.includes("--properties");
const appearanceResourcesOnly = process.argv.includes("--appearance-resources");
const appearanceWatchOnly = process.argv.includes("--appearance-watch-diagnostic");
const appearanceCatalogOnly = process.argv.includes("--appearance-catalog-diagnostic");
const appearanceThemesOnly = process.argv.includes("--appearance-themes") || appearanceWatchOnly || appearanceCatalogOnly;
const appearanceOnly = process.argv.includes("--appearance") || appearanceResourcesOnly || appearanceThemesOnly;
const appearanceProfile = appearanceOnly ? "appearance-" + Date.now() : null;
const filesOnly = process.argv.includes("--files");
const graphsOnly = process.argv.includes("--graphs");
const canvasesOnly = process.argv.includes("--canvases");
const previewsOnly = process.argv.includes("--previews");
const editingToolsOnly = process.argv.includes("--editing-tools");
const formatsOnly = process.argv.includes("--formats");
const composerOnly = process.argv.includes("--composer");
const menusOnly = process.argv.includes("--menus");
const hotkeysSecretsOnly = process.argv.includes("--hotkeys-secrets");
const configurationLifecycleOnly = process.argv.includes("--configuration-lifecycle");
const hotkeysSecretsProfile = hotkeysSecretsOnly ? "hotkeys-secrets-" + Date.now() : null;
const suggestionsOnly = process.argv.includes("--suggestions");
const modalFocusOnly = process.argv.includes("--modal-focus");
const attachmentsOnly = process.argv.includes("--attachments");
const attachmentsProfile = "attachments-" + Date.now();
const autosaveOnly = process.argv.includes("--autosave");
const autosaveProfile = "autosave-" + Date.now();
const modalLayoutOnly = process.argv.includes("--modal-layout");
const draftRescueOnly = process.argv.includes("--draft-rescue");
const draftRescueProfile = draftRescueOnly ? "draft-rescue-" + Date.now() : null;
const rescueReviewOnly = process.argv.includes("--draft-rescue-review");
const rescueReviewProfile = rescueReviewOnly ? "rescue-review-" + Date.now() : null;
const rescueInspectionOnly = process.argv.includes("--draft-rescue-inspection");
const rescueInspectionProfile = rescueInspectionOnly ? "rescue-inspection-" + Date.now() : null;
const rescueReviewStateOnly = process.argv.includes("--draft-rescue-review-state");
const rescueReviewStateProfile = rescueReviewStateOnly ? "rescue-review-state-" + Date.now() : null;
const persistentDraftsDiagnosticOnly = process.argv.includes("--persistent-drafts-text-diagnostic");
const persistentDraftsOnly = process.argv.includes("--persistent-drafts") || persistentDraftsDiagnosticOnly;
const persistentDraftsProfile = persistentDraftsOnly ? "persistent-drafts-" + Date.now() : null;
const renderersOnly = process.argv.includes("--renderers");
const tagsOnly = process.argv.includes("--tags");
const templaterOnly = process.argv.includes("--templater");
const excalidrawOnly = process.argv.includes("--excalidraw");
const reportedPluginsOnly = process.argv.includes("--reported-plugins");
const additionalPluginsOnly = process.argv.includes("--additional-plugins");
const baseSummariesOnly = process.argv.includes("--bases-summaries");
const basesOnly = process.argv.includes("--bases") || baseSummariesOnly;
const recoveryOnly = process.argv.includes("--recovery");
const discoveryOnly = process.argv.includes("--discovery");
const audioOnly = process.argv.includes("--audio");
const documentActionsOnly = process.argv.includes("--document-actions");
const basesInlineAuthoringOnly = process.argv.includes("--bases-inline-authoring");
const tableFileControlsOnly = process.argv.includes("--table-file-controls") || basesInlineAuthoringOnly;
const editorChromeOnly = process.argv.includes("--editor-chrome") || documentActionsOnly || tableFileControlsOnly;
const tabCloseMenusOnly = process.argv.includes("--tab-close-menus");
const entryCopiesOnly = process.argv.includes("--entry-copy");
const viewImageMenusOnly = process.argv.includes("--view-image-menus");
const webPaneMenusOnly = process.argv.includes("--web-pane-menus");
const webHistoryPaneMenusOnly = process.argv.includes("--web-history-pane-menus");
if(webHistoryPaneMenusOnly&&process.argv.slice(2).length!==1)throw Error("Choose the focused background Web history pane-menu workflow once.");
if (webPaneMenusOnly && process.argv.slice(2).length !== 1) { throw new Error("Choose the focused background Web pane-menu workflow once."); }
if(viewImageMenusOnly&&(process.argv.slice(2).length!==1||process.env.SLOPSIDIAN_SMOKE_FRESH_INTERFACE==="1"))throw Error("Choose the focused image-menu workflow once");
if(entryCopiesOnly&&(process.argv.filter(arg=>arg==="--entry-copy").length!==1||process.argv.some(arg=>["--window-menus","--history-menus","--tab-close-menus","--bookmark-file-actions","--navigation-controls","--table-file-controls","--bases-inline-authoring"].includes(arg))||process.env.SLOPSIDIAN_SMOKE_FRESH_INTERFACE==="1"))throw Error("Choose one focused navigation workflow");
const windowMenusOnly = process.argv.includes("--window-menus");
if(tabCloseMenusOnly&&(windowMenusOnly||process.argv.includes("--bookmark-file-actions")||process.env.SLOPSIDIAN_SMOKE_FRESH_INTERFACE==="1"))throw Error("Choose one focused navigation workflow");
const noticeLayoutOnly = process.argv.includes("--notice-layout");
const mixedFilesOnly = process.argv.includes("--mixed-files");
const mixedTransfersOnly = process.argv.includes("--mixed-transfers");
const mixedRemovalOnly = process.argv.includes("--mixed-removal");
const mixedRenameOnly = process.argv.includes("--mixed-rename");
const mixedCopyToOnly = process.argv.includes("--mixed-copyto");
const filesRootMenusOnly = process.argv.includes("--files-root-menus");
const mixedTrashRecoveryOnly = process.argv.includes("--mixed-trash-recovery");
const filesKeyboardOnly = mixedTrashRecoveryOnly || filesRootMenusOnly || process.argv.includes("--files-keyboard");
const fileMoveOnly = filesKeyboardOnly || mixedCopyToOnly || mixedRenameOnly || mixedRemovalOnly || mixedTransfersOnly || mixedFilesOnly || noticeLayoutOnly || process.argv.includes("--file-move");
if(fileMoveOnly&&process.argv.slice(2).length!==1)throw Error("Choose the focused file move workflow once");
const nativeFileActionsOnly = process.argv.includes("--native-file-actions");
if(nativeFileActionsOnly&&process.argv.slice(2).length!==1)throw Error("Choose the focused native file-action workflow once");
const tabGroupMenuOnly = process.argv.includes("--tab-group-menu");
if(tabGroupMenuOnly&&process.argv.slice(2).length!==1)throw Error("Choose the focused background tab-group workflow once");
const searchResultsMenuOnly = process.argv.includes("--search-results-menu");
if(searchResultsMenuOnly&&process.argv.slice(2).length!==1)throw Error("Choose the focused background Search results workflow once");
const bookmarkViewActionsOnly = process.argv.includes("--bookmark-view-actions");
if(bookmarkViewActionsOnly&&process.argv.slice(2).length!==1)throw Error("Choose the focused background bookmark-view workflow once");
const navigationControlsOnly = fileMoveOnly || nativeFileActionsOnly || tabGroupMenuOnly || searchResultsMenuOnly || bookmarkViewActionsOnly || process.argv.includes("--navigation-controls") || windowMenusOnly || tabCloseMenusOnly || entryCopiesOnly || viewImageMenusOnly || webPaneMenusOnly || webHistoryPaneMenusOnly;
const bookmarkFileActionsOnly = fileMoveOnly || nativeFileActionsOnly || tabGroupMenuOnly || searchResultsMenuOnly || bookmarkViewActionsOnly || process.argv.includes("--bookmark-file-actions");
const freshInterfaceOnly = process.env.SLOPSIDIAN_SMOKE_FRESH_INTERFACE === "1";
if (bookmarkFileActionsOnly && (!navigationControlsOnly || freshInterfaceOnly)) { throw new Error("Bookmark file actions require the background navigation fixture."); }
if (freshInterfaceOnly && !navigationControlsOnly) { throw new Error("Fresh Interface startup requires the isolated navigation fixture."); }
const settingsWorkflowOnly = process.argv.includes("--settings-workflow");
const settingsWorkflowProfile = settingsWorkflowOnly ? "shell-settings-" + randomUUID() : null;
const editorImprovementsOnly = process.argv.includes("--editor-improvements");
const presentationStructureLayoutOnly = process.argv.includes("--presentation-structure-layout");
const groupsCrossPropertiesArrangeOnly = process.argv.includes("--groups-cross-properties-arrange");
const summariesTransfersBackgroundsOnly = process.argv.includes("--summaries-transfers-backgrounds");
const formulasFlowTablesOnly = process.argv.includes("--formulas-flow-tables");
const filtersPositionFormattingOnly = process.argv.includes("--filters-position-formatting");
const configMultilineExportOnly = process.argv.includes("--config-multiline-export");
const viewsScaleLinksOnly = process.argv.includes("--views-scale-links");
const navigationCreationOnly = process.argv.includes("--navigation-creation");
const editableDataOnly = process.argv.includes("--editable-data");
const visualAuthoringOnly = process.argv.includes("--visual-authoring");
const exportHandoffHistoryOnly = process.argv.includes("--export-handoff-history");
const inlineStructureAudioOnly = process.argv.includes("--inline-structure-audio");
const embedsTypedBulkOnly = process.argv.includes("--embeds-typed-bulk");
const cardsAudioBulkOnly = process.argv.includes("--cards-audio-bulk");
const viewsInputsOnly = process.argv.includes("--views-inputs");
const authoringControlsOnly = process.argv.includes("--authoring-controls");
const richEditingOnly = process.argv.includes("--rich-editing");
const structuredRecoveryOnly = process.argv.includes("--structured-recovery");
const workflowControlsOnly = process.argv.includes("--workflow-controls");
const propertiesReadingOnly = process.argv.includes("--properties-reading");
const authoringTransfersOnly = process.argv.includes("--authoring-transfers");
const noteManagementOnly = process.argv.includes("--note-management");
const authoringOrganizationOnly = process.argv.includes("--authoring-organization");
const linkAuthoringOnly = process.argv.includes("--link-authoring");
const noteContinuityOnly = process.argv.includes("--note-continuity");
const markdownPolishOnly = process.argv.includes("--markdown-polish");
const markdownInteractionOnly = process.argv.includes("--markdown-interaction");
const editorAssistanceOnly = process.argv.includes("--editor-assistance");
const noteNavigationOnly = process.argv.includes("--note-navigation");
const readingToolsOnly = process.argv.includes("--reading-tools");
const noteWorkflowsOnly = process.argv.includes("--note-workflows");
const editorWorkflowsOnly = process.argv.includes("--editor-workflows");
const readingDiscoveryOnly = process.argv.includes("--reading-discovery");
const editorProductivityOnly = process.argv.includes("--editor-productivity");
const noteAuthoringOnly = process.argv.includes("--note-authoring");
const mermaidOnly = process.argv.includes("--mermaid");
const viewersOnly = process.argv.includes("--viewers");
const viewerProofsOnly = process.argv.includes("--viewer-proofs");
const mathEmbedsOnly = process.argv.includes("--math-embeds");
const workspacesOnly = process.argv.includes("--workspaces");
const workspaceTransitionOnly = process.argv.includes("--workspace-transition");
const outgoingPanesOnly = process.argv.includes("--outgoing-panes");
const outgoingOnly = process.argv.includes("--outgoing") || outgoingPanesOnly;
const focused = [navigationControlsOnly, settingsWorkflowOnly, presentationStructureLayoutOnly, groupsCrossPropertiesArrangeOnly, summariesTransfersBackgroundsOnly, formulasFlowTablesOnly, filtersPositionFormattingOnly, configMultilineExportOnly, viewsScaleLinksOnly, navigationCreationOnly, originalFloatingOnly, nativeRecentsOnly, githubIndexUiOnly, appearanceOnly, backlinkPanesOnly, discoveryPanesOnly, bookmarksOnly, outlinePanesOnly, searchPanesOnly, fileExplorerOnly, folderOperationsOnly, workspaceStartupOnly, communityInstallOnly, paneResizeOnly, diagnosticsOnly, coreVerificationOnly, coreStatusOnly, tabMovementOnly, attachmentsOnly, autosaveOnly, propertiesOnly, filesOnly, graphsOnly, canvasesOnly, previewsOnly, editingToolsOnly, formatsOnly, composerOnly, menusOnly, suggestionsOnly, modalFocusOnly, modalLayoutOnly, draftRescueOnly, rescueReviewOnly, rescueInspectionOnly, rescueReviewStateOnly, renderersOnly, tagsOnly, templaterOnly, excalidrawOnly, reportedPluginsOnly, additionalPluginsOnly, basesOnly, recoveryOnly, discoveryOnly, audioOnly, editorChromeOnly, editorImprovementsOnly, editableDataOnly, visualAuthoringOnly, exportHandoffHistoryOnly, inlineStructureAudioOnly, embedsTypedBulkOnly, cardsAudioBulkOnly, viewsInputsOnly, authoringControlsOnly, richEditingOnly, structuredRecoveryOnly, workflowControlsOnly, propertiesReadingOnly, authoringTransfersOnly, noteManagementOnly, authoringOrganizationOnly, linkAuthoringOnly, noteContinuityOnly, markdownPolishOnly, markdownInteractionOnly, editorAssistanceOnly, noteNavigationOnly, readingToolsOnly, noteWorkflowsOnly, editorWorkflowsOnly, readingDiscoveryOnly, editorProductivityOnly, noteAuthoringOnly, mermaidOnly, workspacesOnly, outgoingOnly, workspaceTransitionOnly, communitySettingsOnly, mathEmbedsOnly, hotkeysSecretsOnly, persistentDraftsOnly, viewersOnly, configurationLifecycleOnly, viewerProofsOnly, systemTrashOnly].filter(Boolean).length;
if (focused > 1 || community && focused) { throw new Error("Choose one focused desktop suite, separately from community acceptance."); }
// Autosave includes a native Reload confirmation, which can activate an OS dialog even when its BrowserWindow is hidden.
const backgroundSafe = navigationControlsOnly || settingsWorkflowOnly || editorChromeOnly || menusOnly || modalFocusOnly || propertiesOnly || mathEmbedsOnly || outlinePanesOnly || appearanceThemesOnly || reportedPluginsOnly || mermaidOnly;
if (!foregroundSmoke && !backgroundSafe) {
  throw new Error("This suite includes native window, focus, dialog or system-clipboard checks. Choose a focused background suite, or explicitly use --smoke-foreground when the desktop is available.");
}
const syntheticAudio = inlineStructureAudioOnly || cardsAudioBulkOnly || viewsInputsOnly || authoringControlsOnly || coreVerificationOnly || audioOnly || (!focused && !community);
const throughChooser = !focused && !process.argv.includes("--explicit-vault") && (!community || process.argv.includes("--chooser"));
const reportName = basesInlineAuthoringOnly ? "bases-inline-authoring-smoke" : tableFileControlsOnly ? "table-file-controls-smoke" : documentActionsOnly ? "document-actions-smoke" : navigationControlsOnly ? "navigation-controls-smoke" : settingsWorkflowOnly ? "settings-workflow-smoke" : presentationStructureLayoutOnly ? "presentation-structure-layout-smoke" : groupsCrossPropertiesArrangeOnly ? "groups-cross-properties-arrange-smoke" : summariesTransfersBackgroundsOnly ? "summaries-transfers-backgrounds-smoke" : formulasFlowTablesOnly ? "formulas-flow-tables-smoke" : filtersPositionFormattingOnly ? "filters-position-formatting-smoke" : configMultilineExportOnly ? "config-multiline-export-smoke" : viewsScaleLinksOnly ? "views-scale-links-smoke" : navigationCreationOnly ? "navigation-creation-smoke" : editableDataOnly ? "editable-data-smoke" : visualAuthoringOnly ? "visual-authoring-smoke" : exportHandoffHistoryOnly ? "export-handoff-history-smoke" : inlineStructureAudioOnly ? "inline-structure-audio-smoke" : embedsTypedBulkOnly ? "embeds-typed-bulk-smoke" : cardsAudioBulkOnly ? "cards-audio-bulk-smoke" : viewsInputsOnly ? "views-inputs-smoke" : authoringControlsOnly ? "authoring-controls-smoke" : richEditingOnly ? "rich-editing-smoke" : structuredRecoveryOnly ? "structured-recovery-smoke" : workflowControlsOnly ? "workflow-controls-smoke" : propertiesReadingOnly ? "properties-reading-smoke" : authoringTransfersOnly ? "authoring-transfers-smoke" : noteManagementOnly ? "note-management-smoke" : authoringOrganizationOnly ? "authoring-organization-smoke" : linkAuthoringOnly ? "link-authoring-smoke" : noteContinuityOnly ? "note-continuity-smoke" : markdownPolishOnly ? "markdown-polish-smoke" : markdownInteractionOnly ? "markdown-interaction-smoke" : editorAssistanceOnly ? "editor-assistance-smoke" : noteNavigationOnly ? "note-navigation-smoke" : readingToolsOnly ? "reading-tools-smoke" : noteWorkflowsOnly ? "note-workflows-smoke" : editorWorkflowsOnly ? "editor-workflows-smoke" : readingDiscoveryOnly ? "reading-discovery-smoke" : editorProductivityOnly ? "editor-productivity-smoke" : noteAuthoringOnly ? "note-authoring-smoke" : editorImprovementsOnly ? "editor-improvements-smoke" : originalFloatingOnly ? "original-floating-import-smoke" : nativeRecentsOnly ? "native-recents-smoke" : nativeOsDragOnly ? "groups-popouts-os-drag-smoke" : appearanceCatalogOnly ? "appearance-catalog-diagnostic-smoke" : appearanceWatchOnly ? "appearance-watch-diagnostic-smoke" : githubIndexUiOnly ? "github-index-ui-smoke" : systemTrashOnly ? "system-trash-smoke" : appearanceThemesOnly ? "appearance-themes-smoke" : appearanceResourcesOnly ? "appearance-resources-smoke" : appearanceOnly ? "appearance-smoke" : outgoingPanesOnly ? "outgoing-panes-smoke" : backlinkPanesOnly ? "backlink-panes-smoke" : discoveryPanesOnly ? "discovery-panes-smoke" : bookmarksOnly ? "bookmarks-workflows-smoke" : outlinePanesOnly ? "outline-panes-smoke" : searchPanesOnly ? "search-panes-smoke" : fileExplorerOnly ? "file-explorer-smoke" : folderOperationsOnly ? "folder-operations-smoke" : workspaceStartupOnly ? "workspace-startup-smoke" : communityInstallOnly ? "community-install-smoke" : paneResizeOnly ? "pane-resize-smoke" : diagnosticsOnly ? "diagnostics-smoke" : groupsPopoutsOnly ? (process.env.SLOPSIDIAN_GROUPS_POPOUTS_ONLY === "forced-close" ? "groups-popouts-forced-close-diagnostic-smoke" : process.env.SLOPSIDIAN_GROUPS_POPOUTS_ONLY === "barrier" ? "groups-popouts-barrier-diagnostic-smoke" : "groups-popouts-smoke") : historyOnly ? "history-smoke" : dockingOnly ? "docking-smoke" : tabMovementOnly ? "tabs-smoke" : coreVerificationOnly ? "core-verification-smoke" : coreStatusOnly ? "core-status-smoke" : attachmentsOnly ? "attachments-smoke" : viewerProofsOnly ? "viewer-proofs-smoke" : autosaveOnly ? "autosave-smoke" : rescueReviewStateOnly ? "rescue-review-state-smoke" : rescueInspectionOnly ? "rescue-inspection-smoke" : rescueReviewOnly ? "rescue-review-smoke" : draftRescueOnly ? "draft-rescue-smoke" : modalLayoutOnly ? "modal-layout-smoke" : modalFocusOnly ? "modal-focus-smoke" : additionalPluginsOnly ? "additional-plugins-smoke" : communitySettingsOnly ? "community-settings-smoke" : tagsOnly ? "tags-smoke" : workspaceTransitionOnly ? "workspace-transition-smoke" : reportedPluginsOnly ? "reported-plugins-smoke" : excalidrawOnly ? "excalidraw-smoke" : renderersOnly ? "renderers-smoke" : templaterOnly ? "templater-smoke" : suggestionsOnly ? "suggestions-smoke" : baseSummariesOnly ? "bases-summaries-smoke" : outgoingOnly ? "outgoing-smoke" : workspacesOnly ? "workspaces-smoke" : mermaidOnly ? "mermaid-smoke" : audioOnly ? "audio-smoke" : community ? "desktop-smoke" : propertiesOnly ? "properties-smoke" : filesOnly ? "files-smoke" : graphsOnly ? "graphs-smoke" : canvasesOnly ? "canvases-smoke" : previewsOnly ? "previews-smoke" : editingToolsOnly ? "editing-tools-smoke" : formatsOnly ? "formats-smoke" : composerOnly ? "composer-smoke" : menusOnly ? "menus-smoke" : basesOnly ? "bases-smoke" : recoveryOnly ? "recovery-smoke" : discoveryOnly ? "discovery-smoke" : editorChromeOnly ? "editor-chrome-smoke" : throughChooser ? "core-smoke" : mathEmbedsOnly ? "math-embeds-smoke" : hotkeysSecretsOnly ? "hotkeys-secrets-smoke" : persistentDraftsDiagnosticOnly ? "persistent-drafts-text-diagnostic-smoke" : persistentDraftsOnly ? "persistent-drafts-smoke" : viewersOnly ? "viewers-smoke" : configurationLifecycleOnly ? "configuration-lifecycle-smoke" : "explicit-vault-smoke";
if (throughLauncher) {
  await import("../../../tools/build.mjs");
}
const evidence = filesMainConfiguration.output;
await mkdir(evidence, { recursive: true });
const errorAudit = createErrorLogAudit(evidence, reportName);
const errorRun = "--error-log-run=" + crypto.randomUUID();
const vault = await mkdtemp(join(evidence, "fixture-"));
await cp(join(root, ".runtime", "DemoVault"), vault, { recursive: true });
await rm(join(vault, ".obsidian", "vault-dotnet-workspace.json"), { force: true });
// Legacy manual-save scenarios explicitly pause autosave; its dedicated suite starts with the default.
const fixtureAppPath = join(vault, ".obsidian", "app.json");
const fixtureAppBytes = await readFile(fixtureAppPath).catch(error => { if (error.code !== "ENOENT") { throw error; } return Buffer.from("{}"); });
const fixtureApp = JSON.parse(fixtureAppBytes.toString("utf8").replace(/^\ufeff/, ""));
if (fileMoveOnly) fixtureApp.showUnsupportedFiles = true; // Declared mixed-binary fixture preference.
// Existing scopes deliberately exercise the in-page preference; the new scope proves the separate-window default.
if (settingsWorkflowOnly) { delete fixtureApp.settingsPopoutWindow; } else { fixtureApp.settingsPopoutWindow = false; }
if (autosaveOnly || attachmentsOnly) { delete fixtureApp.markdownAutosave; } else { fixtureApp.markdownAutosave = false; }
await writeFile(fixtureAppPath, (fixtureAppBytes[0] === 239 ? "\ufeff" : "") + JSON.stringify(fixtureApp));
const originalWorkspace = documentActionsOnly || tableFileControlsOnly ? "{\"main\":{\"id\":\"preserved-main\",\"type\":\"split\",\"direction\":\"vertical\",\"children\":[{\"id\":\"preserved-tabs\",\"type\":\"tabs\",\"children\":[{\"id\":\"preserved-leaf\",\"type\":\"leaf\",\"state\":{\"type\":\"markdown\",\"state\":{\"file\":\"CRLF note.md\",\"mode\":\"source\",\"source\":true}}}]}]},\"active\":\"preserved-leaf\",\"unknown\":\"keep\"}\n" : '{"main":{"id":"preserved-main","type":"split","direction":"vertical","children":[{"id":"preserved-tabs","type":"tabs","children":[{"id":"preserved-leaf","type":"leaf","state":{"type":"empty","state":{}}}]}]},"active":"preserved-leaf","unknown":"keep"}\n';
if (originalFloatingOnly || navigationControlsOnly) { await rm(join(vault, ".obsidian", "workspace.json"), { force: true }); }
else { await writeFile(join(vault, ".obsidian", "workspace.json"), originalWorkspace); }
const crlfContent = "# CRLF preservation\r\n\r\nTODO: Keep the existing encoding.\r\n";
await writeFile(join(vault, "CRLF note.md"), Buffer.from([0xef, 0xbb, 0xbf, ...Buffer.from(crlfContent)]));
if (navigationControlsOnly && !freshInterfaceOnly) { await writeFile(join(vault, "History destination.md"), "# History destination\n\nSynthetic navigation fixture.\n"); }
if(windowMenusOnly){const{WINDOW_MENU_PATH,WINDOW_MENU_SOURCE}=await import("../../../tools/window-menu-scenarios.mjs");await writeFile(join(vault,WINDOW_MENU_PATH),WINDOW_MENU_SOURCE);const path=join(vault,".obsidian/app.json"),config=JSON.parse((await readFile(path,"utf8")).replace(/^\uFEFF/,""));await writeFile(path,JSON.stringify({...config,markdownAutosave:false})+"\n");}
if(tabCloseMenusOnly){const{TAB_CLOSE_INPUTS}=await import("../../../tools/tab-close-scenarios.mjs");for(const[path,text]of Object.entries(TAB_CLOSE_INPUTS))await writeFile(join(vault,path),text);const path=join(vault,".obsidian/app.json"),config=JSON.parse((await readFile(path,"utf8")).replace(/^\uFEFF/,""));await writeFile(path,JSON.stringify({...config,markdownAutosave:false})+"\n");}
if(entryCopiesOnly){const{ENTRY_COPY_INPUTS,ENTRY_COPY_EMPTY}=await import("../../../tools/entry-copy-scenarios.mjs");for(const[path,bytes]of Object.entries(ENTRY_COPY_INPUTS)){await mkdir(dirname(join(vault,path)),{recursive:true});await writeFile(join(vault,path),bytes);}await mkdir(join(vault,ENTRY_COPY_EMPTY));const path=join(vault,".obsidian/app.json"),config=JSON.parse((await readFile(path,"utf8")).replace(/^\uFEFF/,""));await writeFile(path,JSON.stringify({...config,markdownAutosave:false})+"\n");}
if(viewImageMenusOnly){const{VIEW_IMAGE_INPUTS}=await import("../../../tools/view-image-menu-scenarios.mjs");for(const[path,text]of Object.entries(VIEW_IMAGE_INPUTS))await writeFile(join(vault,path),text);}
if(webHistoryPaneMenusOnly){const{WEB_HISTORY_MENU_INPUTS}=await import("../../../tools/web-history-pane-menu-scenarios.mjs");for(const[path,text]of Object.entries(WEB_HISTORY_MENU_INPUTS))await writeFile(join(vault,path),text);}
if(webPaneMenusOnly){await writeFile(join(vault,"Web menu peer.md"),"# Independent Web menu peer Ω\r\n\r\nOriginal stored text.\r\n");}
if(fileMoveOnly){const{FILE_MOVE_INPUTS}=await import("../../../tools/file-move-scenarios.mjs");for(const[path,bytes]of Object.entries(FILE_MOVE_INPUTS)){await mkdir(dirname(join(vault,path)),{recursive:true});await writeFile(join(vault,path),bytes);}const path=join(vault,".obsidian/app.json"),config=JSON.parse(await readFile(path,"utf8"));await writeFile(path,JSON.stringify({...config,markdownAutosave:false})+"\n");}
if(nativeFileActionsOnly){const{NATIVE_FILE_INPUTS}=await import("../../../tools/native-file-actions-scenarios.mjs");for(const[path,bytes]of Object.entries(NATIVE_FILE_INPUTS)){await mkdir(dirname(join(vault,path)),{recursive:true});await writeFile(join(vault,path),bytes);}const path=join(vault,".obsidian/app.json"),config=JSON.parse(await readFile(path,"utf8"));await writeFile(path,JSON.stringify({...config,markdownAutosave:false})+"\n");}
if(tabGroupMenuOnly){const{TAB_GROUP_INPUTS}=await import("../../../tools/tab-group-menu-scenarios.mjs");for(const[path,text]of Object.entries(TAB_GROUP_INPUTS)){await mkdir(dirname(join(vault,path)),{recursive:true});await writeFile(join(vault,path),text);}const path=join(vault,".obsidian/app.json"),config=JSON.parse(await readFile(path,"utf8"));await writeFile(path,JSON.stringify({...config,markdownAutosave:false})+"\n");}
if(searchResultsMenuOnly){const{SEARCH_MENU_INPUTS}=await import("../../../tools/search-results-menu-scenarios.mjs");for(const[path,text]of Object.entries(SEARCH_MENU_INPUTS)){await mkdir(dirname(join(vault,path)),{recursive:true});await writeFile(join(vault,path),text);}const path=join(vault,".obsidian/app.json"),config=JSON.parse(await readFile(path,"utf8"));await writeFile(path,JSON.stringify({...config,markdownAutosave:false})+"\n");}
if(bookmarkViewActionsOnly){const path=join(vault,".obsidian/app.json"),config=JSON.parse(await readFile(path,"utf8"));await writeFile(path,JSON.stringify({...config,markdownAutosave:false})+"\n");await writeFile(join(vault,"Bookmark view peer.md"),"# Independent bookmark peer Ω\n\nOriginal stored peer text.\n");}
if (bookmarkFileActionsOnly) {
  const { BOOKMARK_FILE_ACTIONS_SOURCE } = await import("../../../tools/bookmark-file-actions-scenarios.mjs");
  await writeFile(join(vault, ".obsidian", "bookmarks.json"), BOOKMARK_FILE_ACTIONS_SOURCE);
  await mkdir(join(vault, "Bookmark folder"), { recursive: true });
  await writeFile(join(vault, "Bookmark folder", "Child.md"), "# Synthetic folder note\n");
}
const originalUiBaseline = documentActionsOnly || tableFileControlsOnly ? { workspace: (await readFile(join(vault, ".obsidian", "workspace.json"))).toString("base64"), source: (await readFile(join(vault, "CRLF note.md"))).toString("base64"), originalFilePath: "CRLF note.md", scope: "Actual prelaunch original Markdown owner; BOM/CRLF bytes captured before any app window exists" } : null;
const communityConfiguration = community ? '["sample-plugin"]\n' : "[]\n";
await writeFile(join(vault, ".obsidian", "community-plugins.json"), communityConfiguration);
const failureDirectory = join(vault, ".obsidian", "plugins", "failure-probe");
if (community) {
  await rm(join(vault, ".obsidian", "plugins", "sample-plugin", "data.json"), { force: true });
  await mkdir(failureDirectory);
  await writeFile(join(failureDirectory, "manifest.json"), JSON.stringify({ id: "failure-probe", name: "Load failure probe", version: "0.1.0", description: "Automated rollback fixture", isDesktopOnly: true }));
  await writeFile(join(failureDirectory, "main.js"), `const {Plugin}=require("obsidian"); module.exports=class extends Plugin { onload(){this.addCommand({id:"leaked-command",name:"Must be removed",callback(){}});this.addStatusBarItem().textContent="Must be removed";throw new Error("Expected fixture load failure");} };`);
} else {
  await rm(join(vault, ".obsidian", "plugins"), { recursive: true, force: true });
  await writeFile(join(vault, ".obsidian", "core-plugins.json"), JSON.stringify({ "zk-prefixer": false, "random-note": false, "future-core": { preserve: ["exact"] }, ...(viewImageMenusOnly ? { slides: true } : {}) }));
  for (const id of ["daily-notes", "templates", "zk-prefixer", "command-palette", "backlink", "webviewer"]) {
    await writeFile(join(vault, ".obsidian", id + ".json"), JSON.stringify({
      futureSetting: { preserve: id },
      ...(id === "command-palette" ? { pinned: ["workspace:save-file"] } : {}),
      ...(id === "backlink" ? { backlinkInDocument: true } : {}),
      ...(id === "webviewer" ? { openExternalURLs: true, enableAdblocking: false } : {}),
    }));
  }
}
const createLocation = join(vault, ".startup-vaults");
if (throughChooser) {
  await mkdir(join(createLocation, "Existing vault"), { recursive: true });
  await writeFile(join(createLocation, "Existing vault", "Keep.md"), "Keep the existing vault.\n");
}

const inputEnvironmentArguments = ["--disable-features=CalculateNativeWinOcclusion", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", ...(nativeRecentsOnly ? ["--smoke-profile=" + nativeRecentsProfile] : [])];
if (settingsWorkflowOnly) { inputEnvironmentArguments.push("--smoke-profile=" + settingsWorkflowProfile); }
if (originalFloatingOnly) { inputEnvironmentArguments.push("--smoke-profile=" + originalFloatingProfile); }
if (editorImprovementsOnly) { inputEnvironmentArguments.push("--smoke-profile=editor-improvements-" + Date.now()); }
if (editorChromeOnly) { inputEnvironmentArguments.push("--smoke-profile=editor-chrome-" + Date.now()); }
if (propertiesOnly) { inputEnvironmentArguments.push("--smoke-profile=properties-" + Date.now()); }
if (presentationStructureLayoutOnly) { inputEnvironmentArguments.push("--smoke-profile=presentation-structure-layout-" + Date.now()); }
if (groupsCrossPropertiesArrangeOnly) { inputEnvironmentArguments.push("--smoke-profile=groups-cross-properties-arrange-" + Date.now()); }
if (summariesTransfersBackgroundsOnly) { inputEnvironmentArguments.push("--smoke-profile=summaries-transfers-backgrounds-" + Date.now()); }
if (formulasFlowTablesOnly) { inputEnvironmentArguments.push("--smoke-profile=formulas-flow-tables-" + Date.now()); }
if (filtersPositionFormattingOnly) { inputEnvironmentArguments.push("--smoke-profile=filters-position-formatting-" + Date.now()); }
if (configMultilineExportOnly) { inputEnvironmentArguments.push("--smoke-profile=config-multiline-export-" + Date.now()); }
if (viewsScaleLinksOnly) { inputEnvironmentArguments.push("--smoke-profile=views-scale-links-" + Date.now()); }
if (navigationCreationOnly) { inputEnvironmentArguments.push("--smoke-profile=navigation-creation-" + Date.now()); }
if (editableDataOnly) { inputEnvironmentArguments.push("--smoke-profile=editable-data-" + Date.now()); }
if (visualAuthoringOnly) { inputEnvironmentArguments.push("--smoke-profile=visual-authoring-" + Date.now()); }
if (graphsOnly) { inputEnvironmentArguments.push("--smoke-profile=graphs-" + Date.now()); }
if (canvasesOnly) { inputEnvironmentArguments.push("--smoke-profile=canvases-" + Date.now()); }
if (exportHandoffHistoryOnly) { inputEnvironmentArguments.push("--smoke-profile=export-handoff-history-" + Date.now()); }
if (inlineStructureAudioOnly) { inputEnvironmentArguments.push("--smoke-profile=inline-structure-audio-" + Date.now()); }
if (embedsTypedBulkOnly) { inputEnvironmentArguments.push("--smoke-profile=embeds-typed-bulk-" + Date.now()); }
if (cardsAudioBulkOnly) { inputEnvironmentArguments.push("--smoke-profile=cards-audio-bulk-" + Date.now()); }
if (viewsInputsOnly) { inputEnvironmentArguments.push("--smoke-profile=views-inputs-" + Date.now()); }
if (authoringControlsOnly) { inputEnvironmentArguments.push("--smoke-profile=authoring-controls-" + Date.now()); }
if (richEditingOnly) { inputEnvironmentArguments.push("--smoke-profile=rich-editing-" + Date.now()); }
if (structuredRecoveryOnly) { inputEnvironmentArguments.push("--smoke-profile=structured-recovery-" + Date.now()); }
if (workflowControlsOnly) { inputEnvironmentArguments.push("--smoke-profile=workflow-controls-" + Date.now()); }
if (propertiesReadingOnly) { inputEnvironmentArguments.push("--smoke-profile=properties-reading-" + Date.now()); }
if (authoringTransfersOnly) { inputEnvironmentArguments.push("--smoke-profile=authoring-transfers-" + Date.now()); }
if (noteManagementOnly) { inputEnvironmentArguments.push("--smoke-profile=note-management-" + Date.now()); }
if (authoringOrganizationOnly) { inputEnvironmentArguments.push("--smoke-profile=authoring-organization-" + Date.now()); }
if (linkAuthoringOnly) { inputEnvironmentArguments.push("--smoke-profile=link-authoring-" + Date.now()); }
if (noteContinuityOnly) { inputEnvironmentArguments.push("--smoke-profile=note-continuity-" + Date.now()); }
if (markdownPolishOnly) { inputEnvironmentArguments.push("--smoke-profile=markdown-polish-" + Date.now()); }
if (markdownInteractionOnly) { inputEnvironmentArguments.push("--smoke-profile=markdown-interaction-" + Date.now()); }
if (editorAssistanceOnly) { inputEnvironmentArguments.push("--smoke-profile=editor-assistance-" + Date.now()); }
if (noteNavigationOnly) { inputEnvironmentArguments.push("--smoke-profile=note-navigation-" + Date.now()); }
if (readingToolsOnly) { inputEnvironmentArguments.push("--smoke-profile=reading-tools-" + Date.now()); }
if (noteWorkflowsOnly) { inputEnvironmentArguments.push("--smoke-profile=note-workflows-" + Date.now()); }
if (editorWorkflowsOnly) { inputEnvironmentArguments.push("--smoke-profile=editor-workflows-" + Date.now()); }
if (readingDiscoveryOnly) { inputEnvironmentArguments.push("--smoke-profile=reading-discovery-" + Date.now()); }
if (editorProductivityOnly) { inputEnvironmentArguments.push("--smoke-profile=editor-productivity-" + Date.now()); }
if (noteAuthoringOnly) { inputEnvironmentArguments.push("--smoke-profile=note-authoring-" + Date.now()); }
const applicationArguments = [
  ...(appearanceOnly ? ["--smoke-profile=" + appearanceProfile] : []), ...(hotkeysSecretsOnly ? ["--smoke-profile=" + hotkeysSecretsProfile] : []),
  ...(discoveryPanesOnly ? ["--smoke-profile=" + discoveryPanesProfile] : []),
  ...(bookmarksOnly ? ["--smoke-profile=" + bookmarksProfile] : []),
  ...(attachmentsOnly ? ["--smoke-profile=" + attachmentsProfile] : []),
  ...(autosaveOnly ? ["--smoke-profile=" + autosaveProfile] : []),
  ...inputEnvironmentArguments,
  ...(draftRescueOnly ? ["--smoke-profile=" + draftRescueProfile] : []),
  ...(rescueReviewOnly ? ["--smoke-profile=" + rescueReviewProfile] : []),
  ...(rescueInspectionOnly ? ["--smoke-profile=" + rescueInspectionProfile] : []),
  ...(rescueReviewStateOnly ? ["--smoke-profile=" + rescueReviewStateProfile] : []),
  ...(persistentDraftsOnly ? ["--smoke-profile=" + persistentDraftsProfile] : []),
  ...(workspaceTransitionOnly ? ["--smoke-profile=workspace-transition-" + Date.now()] : []),
  "--smoke", errorRun, ...(navigationControlsOnly ? ["--smoke-profile=navigation-controls-" + Date.now()] : []), ...(configurationLifecycleOnly ? ["--smoke-profile=configuration-lifecycle"] : outgoingOnly ? ["--smoke-profile=outgoing"] : workspacesOnly ? ["--smoke-profile=workspaces"] : mermaidOnly ? ["--smoke-profile=mermaid"] : audioOnly ? ["--smoke-profile=audio"] : recoveryOnly ? ["--smoke-profile=recovery"] : baseSummariesOnly ? ["--smoke-profile=bases-summaries"] : basesOnly ? ["--smoke-profile=bases"] : menusOnly ? ["--smoke-profile=menus"] : composerOnly ? ["--smoke-profile=composer"] : []), ...(syntheticAudio ? ["--smoke-audio"] : []), ...(throughChooser ? [] : [`--vault=${vault}`]),
  "--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0",
];
const executable = join(filesMainConfiguration.packageWork, "stage/Slopsidian/Slopsidian.exe");
const arguments_ = [...applicationArguments];
const artifactPaths = [
  ...(presentationStructureLayoutOnly ? presentationStructureLayoutDependencies : []),
  ...(groupsCrossPropertiesArrangeOnly ? groupsCrossPropertiesArrangeDependencies : []),
  ...(summariesTransfersBackgroundsOnly ? summariesTransfersBackgroundsDependencies : []),
  ...(formulasFlowTablesOnly ? formulasFlowTablesDependencies : []),
  ...(filtersPositionFormattingOnly ? filtersPositionFormattingDependencies : []),
  ...(configMultilineExportOnly ? configMultilineExportDependencies : []),
  ...(viewsScaleLinksOnly ? viewsScaleLinksDependencies : []),
  ...(navigationCreationOnly ? navigationCreationDependencies : []),
  ...(editableDataOnly ? editableDataDependencies : []),
  ...(visualAuthoringOnly ? ["tools/visual-authoring-scenarios.mjs","tools/canvas-workflow-scenarios.mjs","tools/graph-sharing-scenarios.mjs","tools/outgoing-new-destination-scenarios.mjs","tools/cached-github-fixture.mjs","client/canvas.ts","client/canvas-model.ts","client/canvas-preview.ts","client/canvas-chooser.ts","client/canvas-interaction-model.ts","client/note-embed-section.ts","client/note-embed.ts","client/reading.ts","client/graph.ts","client/graph-model.ts","client/graph-worker.ts","client/graph-export.ts","client/graph-export-modal.ts","client/outgoing-links.ts","client/outgoing-pane-view.ts","client/outgoing-mention-intent.ts","client/outgoing-mention-authoring.ts","client/outgoing-mention-bulk.ts","client/outgoing-mention-bulk-review.ts","client/outgoing-new-destination.ts","client/outgoing-new-destination-source.ts","client/outgoing-new-destination-review.ts","client/file-manager.ts","client/vault.ts","client/github-vault.ts","tests/canvas-workflows.test.mjs","tests/graph-export.test.mjs","tests/outgoing-new-destination.test.mjs","tests/smoke-scopes.test.mjs","tests/github-vault.test.mjs","src/RonSijm.Slopsidian/wwwroot/app.css"] : []),
  ...(exportHandoffHistoryOnly ? ["tools/export-handoff-history-scenarios.mjs","client/bases-export-modal.ts","tools/bases-export-scenarios.mjs","tools/structured-property-handoff-scenarios.mjs","tools/recovery-lineage-scenarios.mjs","client/bases-export.ts","client/bases.ts","client/bases-model.ts","client/bases-worker.ts","client/base-embed-render.ts","client/bases-group-state.ts","client/structured-property-handoff.ts","client/structured-properties.ts","client/structured-property-operations.ts","client/properties.ts","client/file-recovery.ts","client/recovery-model.ts","client/recovery-diff.ts","client/editor.ts","client/file-manager.ts","client/vault.ts","tests/bases-export.test.mjs","tests/structured-property-handoff.test.mjs","tests/recovery-lineage.test.mjs","tests/smoke-scopes.test.mjs","src/RonSijm.Slopsidian/wwwroot/app.css"] : []),
  ...(inlineStructureAudioOnly ? ["tools/inline-structure-audio-scenarios.mjs","client/markdown-postprocessors.ts","tests/markdown-postprocessors.test.mjs","client/saved-audio-waveform.ts","client/base-code-blocks.ts","client/structured-property-operations.ts","tools/bases-code-block-scenarios.mjs","tools/structured-property-operations-scenarios.mjs","tools/saved-audio-waveform-scenarios.mjs","client/base-embed.ts","client/base-embed-render.ts","client/reading.ts","client/live-preview.ts","client/bases.ts","client/bases-model.ts","client/bases-cards.ts","client/bases-group-state.ts","client/note-embed.ts","client/structured-properties.ts","client/properties.ts","client/multiline-properties.ts","client/audio-waveform.ts","client/audio-recorder.ts","client/audio-capture.ts","client/editor.ts","tests/bases-code-blocks.test.mjs","tests/structured-property-operations.test.mjs","tests/saved-audio-waveform.test.mjs","tests/structured-properties.test.mjs","tests/audio-waveform.test.mjs","tests/smoke-scopes.test.mjs","src/RonSijm.Slopsidian/wwwroot/app.css"] : []),
  ...(embedsTypedBulkOnly ? ["tools/embeds-typed-bulk-scenarios.mjs","tools/bases-embed-scenarios.mjs","tools/nested-property-types-scenarios.mjs","tools/outgoing-bulk-source-scenarios.mjs","client/base-embed.ts","client/base-embed-render.ts","tests/bases-embeds.test.mjs","tests/outgoing-bulk-source.test.mjs","tests/outgoing-bulk-source-fixture.mjs","client/bases.ts","client/bases-model.ts","client/bases-cards.ts","client/bases-group-state.ts","client/reading.ts","client/live-preview.ts","client/note-embed.ts","client/structured-properties.ts","client/properties.ts","client/multiline-properties.ts","client/outgoing-mention-intent.ts","client/outgoing-mention-authoring.ts","client/outgoing-mention-bulk.ts","client/outgoing-mention-bulk-review.ts","client/outgoing-pane-view.ts","client/outgoing-links.ts","client/editor.ts","tests/structured-properties.test.mjs","tests/outgoing-mention-bulk.test.mjs","tests/smoke-scopes.test.mjs","src/RonSijm.Slopsidian/wwwroot/app.css"] : []),
  ...(cardsAudioBulkOnly ? ["tools/cards-audio-bulk-scenarios.mjs","tools/bases-card-scenarios.mjs","tools/audio-waveform-scenarios.mjs","tools/outgoing-bulk-mention-scenarios.mjs","client/bases.ts","client/bases-model.ts","client/bases-cards.ts","client/bases-group-state.ts","client/audio-recorder.ts","client/audio-waveform.ts","client/audio-capture.ts","client/audio-inputs.ts","client/outgoing-pane-view.ts","client/outgoing-links.ts","client/outgoing-mention-authoring.ts","client/outgoing-mention-bulk.ts","client/outgoing-mention-bulk-review.ts","client/outgoing-mention-intent.ts","client/editor.ts","tests/bases-cards.test.mjs","tests/audio-waveform.test.mjs","tests/outgoing-mention-bulk.test.mjs","tests/outgoing-mention-bulk-fixture.mjs","tests/smoke-scopes.test.mjs","src/RonSijm.Slopsidian/wwwroot/app.css"] : []),
  ...(viewsInputsOnly ? ["tools/views-inputs-scenarios.mjs","tools/bases-list-scenarios.mjs","tools/audio-input-scenarios.mjs","tools/outgoing-visible-authoring-scenarios.mjs","client/bases.ts","client/bases-model.ts","client/bases-group-state.ts","client/audio-capture.ts","client/audio-recorder.ts","client/audio-inputs.ts","client/outgoing-pane-view.ts","client/outgoing-links.ts","client/outgoing-mention-authoring.ts","client/outgoing-mention-intent.ts","src/RonSijm.Slopsidian/wwwroot/app.css","tests/bases-list.test.mjs","tests/audio-inputs.test.mjs","tests/outgoing-visible-authoring.test.mjs","tests/smoke-scopes.test.mjs"] : []),
  ...(authoringControlsOnly ? ["tools/authoring-controls-scenarios.mjs","tools/outgoing-mention-authoring-scenarios.mjs","tools/bases-group-scenarios.mjs","tools/audio-pause-scenarios.mjs","client/outgoing-pane-view.ts","client/outgoing-pane-model.ts","client/outgoing-links.ts","client/outgoing-mention-authoring.ts","client/bases.ts","client/bases-model.ts","client/bases-group-state.ts","client/audio-capture.ts","client/audio-recorder.ts","src/RonSijm.Slopsidian/wwwroot/app.css"] : []),
  ...(richEditingOnly ? ["tools/rich-editing-scenarios.mjs","tools/structured-properties-scenarios.mjs","tools/multiline-inline-footnote-scenarios.mjs","tools/recovery-diff-scenarios.mjs","tools/bulk-system-trash-scenarios.mjs","tools/system-trash-restore.mjs","client/properties.ts","client/structured-properties.ts","client/multiline-properties.ts","client/markdown.ts","client/inline-footnotes.ts","client/footnote-render-model.ts","client/footnote-edit.ts","client/footnote-edit-modal.ts","client/footnotes-pane-model.ts","client/file-recovery.ts","client/recovery-model.ts","client/recovery-diff.ts","client/explorer-trash.ts","client/explorer-trash-modal.ts","client/file-explorer-view.ts","src/RonSijm.Slopsidian/wwwroot/app.css","tests/structured-properties.test.mjs","tests/multiline-inline-footnotes.test.mjs","tests/recovery-diff.test.mjs","tests/smoke-scopes.test.mjs"] : []),
  ...(structuredRecoveryOnly ? ["tools/structured-recovery-scenarios.mjs","tools/multiline-properties-scenarios.mjs","tools/markdown-crlf-scenarios.mjs","tools/trash-recovery-scenarios.mjs","client/properties.ts","client/markdown.ts","client/vault.ts","client/vault-io.ts","client/browser-vault.ts","client/file-manager.ts","client/file-explorer-view.ts","client/contracts.ts","src/RonSijm.Slopsidian/Services/FileOperations.cs","tests/multiline-properties.test.mjs","tests/markdown-crlf-structure.test.mjs","tests/trash-recovery.test.mjs","tests/trash-recovery-host.test.mjs","tests/smoke-scopes.test.mjs","client/multiline-properties.ts","client/explorer-trash-recovery.ts","client/explorer-trash-recovery-modal.ts","client/explorer-trash-recovery-browser.ts","client/heading-authoring.ts","client/block-authoring.ts","src/RonSijm.Slopsidian/Services/VaultService.TrashRecovery.cs","src/RonSijm.Slopsidian/Services/VaultService.Files.cs","src/RonSijm.Slopsidian/wwwroot/app.css","tests/markdown-crlf-authoring.test.mjs"] : []),

  ...(workflowControlsOnly ? ["tools/workflow-controls-scenarios.mjs","tools/property-link-authoring-scenarios.mjs","tools/reading-bulk-fold-scenarios.mjs","tools/explorer-removal-choices-scenarios.mjs","client/app.ts","client/editor-fold-commands.ts","client/properties.ts","client/property-value-suggestions.ts","client/file-manager.ts","client/explorer-trash.ts","client/explorer-trash-modal.ts","client/file-explorer-view.ts","client/reading.ts","client/reading-folding.ts","client/reading-list-folding.ts","client/reading-callout-folding.ts","client/fold-state-storage.ts","tests/property-link-authoring.test.mjs","tests/reading-bulk-folds.test.mjs","tests/explorer-removal-choices.test.mjs","tests/smoke-scopes.test.mjs"] : []),  ...(propertiesReadingOnly ? ["tools/properties-reading-scenarios.mjs","tools/property-workflows-scenarios.mjs","tools/crosspane-drop-scenarios.mjs","tools/reading-callout-scenarios.mjs","client/properties.ts","client/property-value-suggestions.ts","client/file-manager.ts","client/file-explorer-view.ts","client/explorer-move-modal.ts","client/explorer-move.ts","client/reading.ts","client/reading-search.ts","client/fold-state-storage.ts","src/RonSijm.Slopsidian/wwwroot/app.css","client/explorer-note-drag.ts","client/reading-callout-folding.ts","client/heading-authoring.ts","client/markdown.ts","tests/property-workflows.test.mjs","tests/property-heading-creation.test.mjs","tests/property-note-creation.test.mjs","tests/property-value-suggestions.test.mjs","tests/properties-panes.test.mjs","tests/file-explorer.test.mjs","tests/fold-state-storage.test.mjs","tests/reading-callout-folding.test.mjs","tests/reading-search.test.mjs","tests/reading-folding.test.mjs","tests/reading-list-folding.test.mjs","tests/reading-tasks.test.mjs","tests/editor-history-selection.test.mjs","tests/smoke-scopes.test.mjs","tests/heading-authoring.test.mjs","tests/markdown.test.mjs","tests/builtin-suggestions.test.mjs"] : []),
  ...(authoringTransfersOnly ? ["tools/authoring-transfers-scenarios.mjs","tools/setext-authoring-scenarios.mjs","tools/callout-authoring-scenarios.mjs","tools/property-heading-creation-scenarios.mjs","tools/explorer-drop-scenarios.mjs","client/heading-authoring.ts","client/block-authoring.ts","client/markdown.ts","client/builtin-suggestions.ts","client/property-value-suggestions.ts","client/properties.ts","client/file-manager.ts","client/file-explorer-view.ts","client/explorer-move-modal.ts","client/explorer-move.ts","src/RonSijm.Slopsidian/wwwroot/app.css","tests/heading-authoring.test.mjs","tests/block-authoring.test.mjs","tests/markdown.test.mjs","tests/property-heading-creation.test.mjs","tests/property-value-suggestions.test.mjs","tests/property-note-creation.test.mjs","tests/file-explorer.test.mjs"] : []),
  ...(noteManagementOnly ? ["tools/note-management-scenarios.mjs","tools/heading-chain-scenarios.mjs","tools/block-extended-scenarios.mjs","tools/explorer-rename-scenarios.mjs","tools/explorer-trash-scenarios.mjs","client/heading-authoring.ts","client/block-authoring.ts","client/builtin-suggestions.ts","client/markdown.ts","client/explorer-rename.ts","client/explorer-rename-modal.ts","client/explorer-trash.ts","client/explorer-trash-modal.ts","client/file-explorer-view.ts","client/file-manager.ts","tests/heading-authoring.test.mjs","tests/block-authoring.test.mjs","tests/markdown.test.mjs","tests/builtin-suggestions.test.mjs","tests/explorer-rename.test.mjs","tests/client-folder-operations.test.mjs","tests/file-explorer.test.mjs"] : []),
  ...(authoringOrganizationOnly ? ["tools/authoring-organization-scenarios.mjs","tools/heading-authoring-scenarios.mjs","tools/block-kinds-scenarios.mjs","tools/explorer-move-scenarios.mjs","client/heading-authoring.ts","client/block-authoring.ts","client/builtin-suggestions.ts","client/markdown.ts","client/file-manager.ts","client/explorer-move.ts","client/explorer-move-modal.ts","client/file-explorer-view.ts","tests/heading-authoring.test.mjs","tests/block-authoring.test.mjs","tests/builtin-suggestions.test.mjs","tests/client-folder-operations.test.mjs","tests/file-explorer.test.mjs"] : []),
  ...(linkAuthoringOnly ? ["client/workspace.ts","tests/editor-api.test.mjs","tools/link-authoring-scenarios.mjs","tools/unresolved-heading-scenarios.mjs","tools/block-authoring-scenarios.mjs","tools/property-note-creation-scenarios.mjs","client/unresolved-heading-completion.ts","client/block-authoring.ts","client/builtin-suggestions.ts","client/editor.ts","client/file-manager.ts","client/property-value-suggestions.ts","client/properties.ts","tests/unresolved-heading-completion.test.mjs","tests/block-authoring.test.mjs","tests/property-note-creation.test.mjs","tests/builtin-suggestions.test.mjs","tests/property-value-suggestions.test.mjs"] : []),
  ...(noteContinuityOnly ? ["tools/note-continuity-scenarios.mjs","tools/editor-fold-state-scenarios.mjs","tools/reading-fold-state-scenarios.mjs","tools/note-creation-scenarios.mjs","client/fold-state-storage.ts","client/editor-fold-state.ts","client/reading-fold-state.ts","client/editor.ts","client/reading.ts","client/workspace.ts","client/builtin-suggestions.ts","client/builtin-suggestion-model.ts","client/file-manager.ts","tests/fold-state-storage.test.mjs","tests/editor-fold-state.test.mjs","tests/reading-fold-state.test.mjs","tests/builtin-suggestions.test.mjs","tests/file-settings.test.mjs"] : []),
  ...(markdownPolishOnly ? ["tools/markdown-polish-scenarios.mjs","tools/extra-highlighting-scenarios.mjs","tools/markdown-pairing-scenarios.mjs","tools/reading-task-scenarios.mjs","client/reading.ts","client/reading-tasks.ts","client/reading-list-folding.ts","client/code-highlighting.ts","client/editor-markdown-pairing.ts","client/editor-spellcheck.ts","tests/code-highlighting.test.mjs","tests/reading-tasks.test.mjs","tests/editor-markdown-pairing.test.mjs"] : []),
  ...(markdownInteractionOnly ? ["tools/markdown-interaction-scenarios.mjs","tools/reading-list-folding-scenarios.mjs","tools/markdown-pairing-scenarios.mjs","tools/reading-task-scenarios.mjs","client/reading.ts","client/reading-list-folding.ts","client/reading-tasks.ts","client/reading-folding.ts","client/reading-search.ts","client/editor-preferences.ts","client/editor-typing.ts","client/editor-markdown-pairing.ts","client/editor-spellcheck.ts","client/editor.ts","client/app.ts","tests/reading-list-folding.test.mjs","tests/reading-tasks.test.mjs","tests/editor-markdown-pairing.test.mjs","tests/editor-typing.test.mjs","tests/editor-preferences.test.mjs"] : []),
  ...(editorAssistanceOnly ? ["tools/editor-assistance-scenarios.mjs","tools/reading-folding-scenarios.mjs","tools/typing-control-scenarios.mjs","tools/fuzzy-completion-scenarios.mjs","client/reading.ts","client/reading-folding.ts","client/reading-search.ts","client/editor-preferences.ts","client/editor-typing.ts","client/editor.ts","client/editor-language.ts","client/editor-spellcheck.ts","client/builtin-suggestion-model.ts","client/app.ts","tests/reading-search.test.mjs","tests/editor-preferences.test.mjs","tests/builtin-suggestions.test.mjs"] : []),
  ...(noteNavigationOnly ? ["tools/note-navigation-scenarios.mjs","tools/folding-control-scenarios.mjs","tools/properties-subpath-scenarios.mjs","tools/file-selection-scenarios.mjs","client/editor-preferences.ts","client/editor.ts","client/editor-spellcheck.ts","client/file-explorer-view.ts","client/file-explorer-model.ts","client/property-value-suggestions.ts","client/properties.ts","tests/editor-preferences.test.mjs","tests/file-explorer.test.mjs","tests/property-value-suggestions.test.mjs"] : []),
  ...(readingToolsOnly ? ["tools/reading-tools-scenarios.mjs","tools/reading-regex-scenarios.mjs","tools/language-highlighting-scenarios.mjs","tools/properties-link-scenarios.mjs","client/reading-search.ts","client/search-pattern.ts","client/editor-search.ts","client/code-highlighting.ts","client/property-value-suggestions.ts","client/properties.ts","tests/reading-search.test.mjs","tests/editor-search.test.mjs","tests/code-highlighting.test.mjs","tests/property-value-suggestions.test.mjs"] : []),
  ...(noteWorkflowsOnly ? ["tools/note-workflows-scenarios.mjs","tools/hierarchical-heading-scenarios.mjs","tools/properties-completion-scenarios.mjs","tools/reading-selection-scenarios.mjs","client/links.ts","client/file-manager.ts","client/builtin-suggestion-model.ts","client/builtin-suggestions.ts","client/properties.ts","client/property-value-suggestions.ts","client/reading-search.ts","tests/heading-links.test.mjs","tests/frontmatter-guard.test.mjs","tests/builtin-suggestions.test.mjs","tests/property-value-suggestions.test.mjs","tests/reading-search.test.mjs"] : []),
  ...(editorWorkflowsOnly ? ["tools/editor-workflows-scenarios.mjs","tools/cursor-handoff-scenarios.mjs","tools/multi-range-search-scenarios.mjs","tools/spellcheck-management-scenarios.mjs","client/editor.ts","client/workspace.ts","client/editor-search.ts","client/editor-spellcheck.ts","client/spellcheck-settings.ts","desktop/spellcheck.cjs","desktop/main.cjs","tests/cursor-handoff.test.mjs","tests/editor-search.test.mjs","tests/editor-spellcheck.test.mjs"] : []),
  ...(readingDiscoveryOnly ? ["tools/reading-discovery-scenarios.mjs","tools/reading-search-scenarios.mjs","tools/global-heading-scenarios.mjs","tools/expanded-highlighting-scenarios.mjs","client/reading-search.ts","client/reading.ts","client/workspace.ts","client/editor-search-commands.ts","client/builtin-suggestion-model.ts","client/builtin-suggestions.ts","client/code-highlighting.ts","tests/reading-search.test.mjs","tests/builtin-suggestions.test.mjs","tests/code-highlighting.test.mjs"] : []),
  ...(editorProductivityOnly ? ["tools/editor-productivity-scenarios.mjs","tools/editor-preference-scenarios.mjs","tools/property-value-scenarios.mjs","tools/selection-search-scenarios.mjs","client/editor-preferences.ts","client/editor-spellcheck.ts","client/editor.ts","client/editor-search.ts","client/builtin-suggestion-model.ts","client/builtin-suggestions.ts","client/app.ts","tests/editor-preferences.test.mjs","tests/editor-search.test.mjs","tests/builtin-suggestions.test.mjs"] : []),
  ...(noteAuthoringOnly ? ["tools/note-authoring-scenarios.mjs","tools/spellcheck-scenarios.mjs","tools/subpath-suggestion-scenarios.mjs","tools/print-export-scenarios.mjs","tools/save-test-pdf.ps1","client/editor-spellcheck.ts","client/print-export.ts","client/print-export-model.ts","client/builtin-suggestion-model.ts","client/builtin-suggestions.ts","client/editor.ts","client/editor-host.ts","client/app.ts","desktop/spellcheck.cjs","desktop/print-export.cjs","desktop/main.cjs","tests/editor-spellcheck.test.mjs","tests/print-export.test.mjs","tests/builtin-suggestions.test.mjs","src/RonSijm.Slopsidian/Components/Pages/Home.razor","src/RonSijm.Slopsidian/Components/Pages/Home.razor.cs"] : []),
  ...(editorImprovementsOnly ? ["tools/editor-improvements-scenarios.mjs", "tools/code-highlighting-scenarios.mjs", "tools/editor-search-scenarios.mjs", "tools/builtin-suggestion-scenarios.mjs", "tests/code-highlighting.test.mjs", "tests/editor-search.test.mjs", "tests/builtin-suggestions.test.mjs"] : []),
  ...(originalFloatingOnly ? ["tools/web-smoke-quit.cjs", "desktop/popout-windows.cjs", "client/workspace-window.ts"] : []),
  ...(originalFloatingOnly ? ["tools/original-floating-import-scenario.mjs", "client/workspace-import.ts", "client/workspace-startup.ts", "tests/original-floating-import.test.mjs", "tests/original-floating-import-scenario.test.mjs", "tests/fixtures/original-obsidian-1.12.7/workspace.floating-open.json", "tests/fixtures/original-obsidian-1.12.7/capture-result.json"] : []),
  ...(nativeRecentsOnly ? ["desktop/native-recent-vaults.cjs", "desktop/local-storage.cjs", "client/native-recents.ts", "client/editor-host.ts", "src/RonSijm.Slopsidian/Components/Pages/Home.razor", "src/RonSijm.Slopsidian/Components/Pages/Home.razor.cs", "tools/native-recent-vault-scenarios.mjs", "tests/native-recent-vaults.test.mjs"] : []),
  ...(nativeOsDragOnly ? ["tools/native-os-drag.mjs", "tools/native-os-drag-scenario.mjs", "tools/native-window-layout.mjs", "tools/workspace-os-tab-drag-scenario.mjs", "tests/native-os-drag.test.mjs", "tests/workspace-os-tab-drag-scenario.test.mjs", "tests/workspace-tab-drag-windows.test.mjs"] : []),
  join("src", "RonSijm.Slopsidian", "bin", "Debug", "net10.0", "RonSijm.Slopsidian.dll"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "js", "editor-host.js"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "js", "editor-host.css"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "js", "codemirror-license.txt"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "js", "hypermd-license.txt"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "js", "web-reader-extract.js"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "js", "web-reader-extract.js.LEGAL.txt"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "js", "web-reader-licenses.txt"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "js", "search-worker.js"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "js", "graph-worker.js"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "js", "bases-worker.js"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "js", "mermaid-frame.js"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "js", "mermaid-api.js"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "js", "mermaid-api.js.LEGAL.txt"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "js", "mermaid-licenses.txt"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "js", "katex-license.txt"),
  ...["pdf-api.js", "pdf-worker.js", "pdf-licenses.txt", "pdf/wasm/jbig2.wasm", "pdf/wasm/openjpeg.wasm", "pdf/wasm/qcms_bg.wasm", "pdf/cmaps/Adobe-Japan1-UCS2.bcmap.txt", "pdf/standard_fonts/LiberationSans-Regular.ttf.txt"].map(name => join("src", "RonSijm.Slopsidian", "wwwroot", "js", ...name.split("/"))),
  join("src", "RonSijm.Slopsidian", "wwwroot", "mermaid-frame.html"),
  join("desktop", "main.cjs"),
  join("desktop", "draft-rescue.cjs"),
  join("desktop", "draft-rescue-catalog.cjs"),
  join("desktop", "draft-rescue-inspector.cjs"),
  join("desktop", "draft-rescue-review-state.cjs"),
  join("desktop", "persistent-draft-storage.cjs"),
  join("desktop", "local-storage.cjs"),
  join("desktop", "secret-storage.cjs"),
  join("desktop", "web-viewer.cjs"),
  join("desktop", "web-viewer-policy.cjs"),
  join("desktop", "web-reader.cjs"),
  join("desktop", "web-zoom.cjs"),
  join("shared", "web-zoom.cjs"),
  join("desktop", "audio-permissions.cjs"),
  join("desktop", "attachment-source.cjs"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "app.css"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "icons.svg"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "icons-LICENSE.txt"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "lucide-icons.svg"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "lucide-icons-LICENSE.txt"),
  join("tools", "smoke.mjs"),
  join("tools", "reading-scenarios.mjs"),
  join("tools", "outgoing-scenarios.mjs"),
  join("tools", "discovery-scenarios.mjs"),
  join("tools", "editor-chrome-scenarios.mjs"),
  ...["document-search-ui-scenarios.mjs", "property-controls-scenarios.mjs", "reading-callout-scenarios.mjs", "callout-palette-probe.mjs"].map(name => join("tools", name)),
  join("tools", "view-scenarios.mjs"),
  join("tools", "organization-scenarios.mjs"),
  ...(propertiesOnly ? ["tools/properties-pane-scenarios.mjs", "tools/cached-github-fixture.mjs", "client/properties.ts", "client/properties-lexemes.ts", "client/properties-pane-model.ts", "client/property-types.ts", "client/file-settings.ts", "client/file-manager.ts", "client/settings.ts", "tests/properties-panes.test.mjs", "tests/file-settings.test.mjs"] : []),
  ...(appearanceThemesOnly ? appearanceThemeVerificationPaths : appearanceResourcesOnly ? appearanceResourceVerificationPaths : appearanceOnly ? appearanceVerificationPaths : []),
  join("tools", "file-scenarios.mjs"),
  join("tools", "graph-scenarios.mjs"),
  join("tools", "bookmark-view-actions-scenarios.mjs"),
  join("tools", "search-results-menu-scenarios.mjs"),
  join("tools", "tab-group-menu-scenarios.mjs"),
  join("tools", "native-file-actions-scenarios.mjs"),
  join("tools", "file-move-scenarios.mjs"),
  join("tools", "canvas-scenarios.mjs"),
  join("tools", "preview-scenarios.mjs"),
  join("tools", "editing-tools-scenarios.mjs"),
  join("tools", "format-scenarios.mjs"),
  join("tools", "composer-scenarios.mjs"),
  join("tools", "menu-scenarios.mjs"),
  ...(configurationLifecycleOnly ? ["tools/configuration-lifecycle-scenarios.mjs", "tools/cached-github-fixture.mjs", "client/configuration.ts", "client/file-settings.ts", "client/core-plugins.ts", "client/core-settings.ts", "client/vault.ts", "client/contracts.ts", "client/github-vault.ts", "client/browser-vault.ts", "src/RonSijm.Slopsidian/Services/VaultService.Configuration.cs", "src/RonSijm.Slopsidian/Services/VaultService.Core.cs", "src/RonSijm.Slopsidian/Services/CorePlugins.cs", "tests/configuration-lifecycle.test.mjs", "tests/core-settings-version.test.mjs"] : []),
  ...(hotkeysSecretsOnly ? ["tools/hotkeys-secrets-scenarios.mjs", "client/hotkeys.ts", "client/hotkey-settings.ts", "client/secret-storage.ts", "client/ui.ts", "client/settings.ts", "client/app.ts", "client/plugin-host.ts", "client/editor-host.ts", "desktop/secret-storage.cjs", "tests/hotkeys-secrets.test.mjs", "src/RonSijm.Slopsidian/wwwroot/app.css"] : []),
  ...(attachmentsOnly ? ["client/attachment-import.ts","client/attachments.ts","client/workspace.ts","client/app.ts","client/desktop-ui.ts","tests/attachment-import.test.mjs","tools/attachment-scenarios.mjs"] : []),
  ...(autosaveOnly ? ["tools/autosave-scenarios.mjs", "client/markdown-autosave.ts", "client/markdown-autosave-ui.ts", "client/workspace.ts", "client/editor-host.ts", "client/app.ts", "client/browser-vault.ts", "tests/markdown-autosave.test.mjs"] : []),
  ...(settingsWorkflowOnly ? ["client/settings-controller.ts", "client/settings-search.ts", "client/settings.ts", "desktop/settings-window.cjs", "tools/settings-workflow-scenarios.mjs", "tools/settings-target.mjs"] : []),
  ...(modalFocusOnly ? ["tools/modal-focus-scenarios.mjs", "client/modal-focus.ts", "client/ui.ts", "tests/modal-focus.test.mjs"] : []),
  ...(modalLayoutOnly ? ["tools/modal-layout-scenarios.mjs", "client/modal-focus.ts", "client/ui.ts"] : []),
  ...(draftRescueOnly ? ["tools/draft-rescue-scenarios.mjs", "client/draft-rescue.ts", "client/workspace.ts", "client/editor-host.ts", "tests/draft-rescue.test.mjs"] : []),
  ...(rescueReviewOnly ? ["tools/draft-rescue-review-scenarios.mjs", "client/draft-rescue-review.ts", "client/editor-host.ts", "tests/draft-rescue-catalog.test.mjs"] : []),
  ...(rescueInspectionOnly ? ["tools/draft-rescue-inspection-scenarios.mjs", "tools/draft-rescue-review-scenarios.mjs", "client/draft-rescue-review.ts", "client/draft-rescue-inspector.ts", "tests/draft-rescue-inspector.test.mjs"] : []),
  ...(rescueReviewStateOnly ? ["tools/draft-rescue-review-state-scenarios.mjs", "client/draft-rescue-review.ts", "tests/draft-rescue-review-state.test.mjs"] : []),
  ...(persistentDraftsOnly ? ["tools/persistent-drafts-scenarios.mjs", "tools/persistent-drafts-scenarios-text.mjs", "client/persistent-draft-owners.ts", "client/persistent-draft-providers.ts", "tests/persistent-drafts-text.test.mjs", "client/persistent-draft-model.ts", "client/persistent-drafts.ts", "client/persistent-draft-review.ts", "client/draft-rescue-review.ts", "tests/persistent-drafts.test.mjs"] : []),
  join("tools", "community-plugin-test-helpers.mjs"),
  join("tools", "suggestion-scenarios.mjs"),
  join("tools", "renderer-scenarios.mjs"),
  join("tools", "core-foundation-scenarios.mjs"),
  join("tools", "core-verification-scenarios.mjs"),
  join("tools", "tab-movement-scenarios.mjs"),
  join("tools", "workspace-docking-scenarios.mjs"),
  join("tools", "workspace-history-scenarios.mjs"),
  join("tools", "workspace-popout-scenarios.mjs"),
  ...(bookmarksOnly ? ["tools/bookmark-scenarios.mjs", "tools/graph-scenarios.mjs", "tools/organization-scenarios.mjs", "tools/cached-github-fixture.mjs", "client/bookmarks.ts", "client/graph.ts", "client/desktop-ui.ts", "tests/bookmarks.test.mjs"] : []),
  ...(discoveryOnly ? ["tools/cached-github-fixture.mjs", "client/links.ts", "client/metadata.ts", "client/vault.ts", "client/file-manager.ts", "client/desktop-ui.ts", "client/recent-files.ts", "client/workspace.ts", "client/workspace-startup.ts", "client/bookmarks.ts", "tests/markdown.test.mjs", "tests/workspace-tabs.test.mjs", "tests/workspace-startup.test.mjs", "tests/workspace-transition.test.mjs"] : []),
  ...(discoveryPanesOnly ? ["tools/discovery-pane-scenarios.mjs", "tools/inline-footnote-scenarios.mjs", "client/inline-footnotes.ts", "client/footnote-render-model.ts", "client/reading.ts", "client/footnote-edit.ts", "client/footnote-edit-modal.ts", "tests/inline-footnotes.test.mjs", "tools/cached-github-fixture.mjs", "client/tags-pane-view.ts", "client/tags-pane-model.ts", "client/footnotes-pane-view.ts", "client/footnotes-pane-model.ts", "client/discovery-views.ts", "client/sidebars.ts", "client/search-pane-model.ts", "client/bookmarks.ts", "client/workspace.ts", "tests/discovery-panes.test.mjs", "tests/workspace-tabs.test.mjs", "src/RonSijm.Slopsidian/wwwroot/app.css"] : []),
  ...(githubIndexUiOnly ? ["tools/github-index-ui-scenarios.mjs","tools/cached-github-fixture.mjs","client/github-index.ts","client/github-index-ui.ts","client/github-offline-ui.ts","client/github-vault.ts","plugins/github-vault/provider.ts","tests/github-vault.test.mjs"] : []),
  ...(backlinkPanesOnly ? ["tools/backlink-pane-scenarios.mjs","tools/cached-github-fixture.mjs","client/backlink-view.ts","client/backlink-model.ts","client/discovery-views.ts","client/sidebars.ts","tests/backlink-panes.test.mjs","src/RonSijm.Slopsidian/wwwroot/app.css"] : []),
  ...(outgoingPanesOnly ? ["tools/outgoing-pane-scenarios.mjs", "tools/cached-github-fixture.mjs", "client/outgoing-pane-view.ts", "client/outgoing-pane-model.ts", "client/outgoing-links.ts", "client/sidebars.ts", "client/workspace.ts", "tests/outgoing-panes.test.mjs", "tests/workspace-tabs.test.mjs", "src/RonSijm.Slopsidian/wwwroot/app.css"] : []),
  ...(outlinePanesOnly ? ["tools/outline-pane-scenarios.mjs", "tools/outline-reorder-scenarios.mjs", "tools/cached-github-fixture.mjs", "client/outline-view.ts", "client/outline-model.ts", "client/outline-reorder.ts", "client/desktop-ui.ts", "client/sidebars.ts", "tests/outline-panes.test.mjs", "src/RonSijm.Slopsidian/wwwroot/app.css"] : []),
  ...(searchPanesOnly ? ["tools/search-pane-scenarios.mjs", "tools/cached-github-fixture.mjs", "client/search-view.ts", "client/search-task.ts", "client/search-pane-model.ts", "client/discovery-views.ts", "client/sidebars.ts", "tests/search-panes.test.mjs", "src/RonSijm.Slopsidian/wwwroot/app.css"] : []),
  ...(systemTrashOnly ? ["tools/system-trash-scenarios.mjs", "tools/system-trash-restore.mjs", "client/file-manager.ts", "client/vault.ts", "client/file-settings.ts", "client/desktop-ui.ts", "tests/system-trash.test.mjs", "tests/client-folder-operations.test.mjs", "src/RonSijm.Slopsidian/Services/SystemTrash.cs", "src/RonSijm.Slopsidian/Services/VaultService.Files.cs"] : []),
  ...(folderOperationsOnly ? ["tools/folder-operations-scenarios.mjs", "client/file-manager.ts", "client/vault.ts", "client/links.ts", "tests/folder-operations.test.mjs", "tests/client-folder-operations.test.mjs", "src/RonSijm.Slopsidian/Services/VaultService.Folders.cs"] : []),
  ...(fileExplorerOnly ? ["tools/file-explorer-scenarios.mjs", "client/file-explorer-model.ts", "client/file-explorer-view.ts", "client/desktop-ui.ts", "client/sidebars.ts", "tests/file-explorer.test.mjs", "src/RonSijm.Slopsidian/wwwroot/app.css"] : []),
  ...(workspaceStartupOnly ? ["tools/workspace-startup-scenarios.mjs", "client/workspace-startup.ts", "client/workspace-import.ts", "tests/workspace-startup.test.mjs", "src/RonSijm.Slopsidian/Services/VaultService.WorkspaceImport.cs"] : []),
  ...(paneResizeOnly ? ["tools/pane-resize-scenarios.mjs", "client/workspace-pane-resize.ts", "client/workspace-pane-size.ts", "tests/workspace-pane-size.test.mjs"] : []),
  ...(tabMovementOnly ? ["client/workspace.ts", "client/workspace-dom.ts", "client/workspace-tab-drag.ts", "client/workspace-dock.ts", "client/desktop-ui.ts", "tests/workspace-tabs.test.mjs", ...(groupsPopoutsOnly ? ["client/workspace-groups.ts", "client/workspace-window.ts", "client/realm.ts", "client/menu.ts", "client/ui.ts", "client/editor.ts", "client/views.ts", "desktop/popout-windows.cjs", "desktop/main.cjs", "tools/workspace-popout-scenarios.mjs", "tools/resize-observer-diagnostic.mjs", "tools/native-window-close.mjs", "tests/native-window-close.test.mjs", "tests/core-plugin-fixture.test.mjs", "tests/resize-observer-diagnostic.test.mjs", "tools/webviewer-scenarios.mjs", "tests/workspace-groups-popouts.test.mjs", "client/web-viewer.ts", "client/web-reader-frame.ts", "desktop/web-viewer.cjs", "tests/web-reader-popout.test.mjs", "tests/web-viewer-popout-host.test.mjs"] : []), ...(historyOnly ? ["client/workspace-history.ts", "client/editor.ts", "client/builtin-hotkeys.ts", "tools/workspace-history-scenarios.mjs", "tests/workspace-history.test.mjs"] : [])] : []),
  join("tools", "core-verification-targets.mjs"),
  join("src", "RonSijm.Slopsidian", "wwwroot", "core-verification.json"),
  join("tools", "render-child-scenarios.mjs"),
  ...(tagsOnly ? [join("tools", "tag-scenarios.mjs"), join("tools", "rendering-parity-scenarios.mjs"), ...["reading", "live-preview", "editor", "markdown", "properties", "page-preview", "workspace"].map(name => join("client", name + ".ts"))] : []),
  ...(communitySettingsOnly ? [join("tools", "community-settings-scenarios.mjs"), join("client", "community-settings.ts"), join("client", "plugin-host.ts"), join("client", "editor-host.ts"), join("tests", "community-plugins.test.mjs")] : []),
  ...(communityInstallOnly ? ["tools\\community-install-scenarios.mjs", "tools\\community-marketplace-scenarios.mjs", "tools\\cached-github-fixture.mjs", "client\\community-bulk.ts", "client\\community-readme.ts", "client\\plugin-id.ts", "tests\\community-marketplace.test.mjs", "client\\community-browser.ts", "client\\community-browser.css", "client\\community-catalog.ts", "client\\community-settings.ts", "client\\plugin-host.ts", "client\\contracts.ts", "client\\browser-vault.ts", "tests\\community-plugins.test.mjs", "src\\RonSijm.Slopsidian\\Program.cs", "src\\RonSijm.Slopsidian\\Services\\CommunityDownloads.cs", "src\\RonSijm.Slopsidian\\Components\\App.razor", "src\\RonSijm.Slopsidian\\wwwroot\\js\\editor-host.css"] : []),
  join("tools", "templater-scenarios.mjs"),
  ...(excalidrawOnly ? [join("tools", "excalidraw-scenarios.mjs")] : []),
  ...(reportedPluginsOnly ? [join("tools", "reported-plugin-scenarios.mjs")] : []),
  ...(additionalPluginsOnly ? ["tools\\additional-plugin-scenarios.mjs", "tools\\additional-plugin-assets.mjs", "tools\\additional-plugin-workflows.mjs", "tools\\additional-plugin-next-workflows.mjs", ...["plugin-host", "plugin", "legacy-constructors", "ui", "settings", "icons", "dom", "menu", "suggestions", "desktop-ui", "file-manager", "views", "workspace", "app", "editor", "editor-host", "protocol", "markdown-embed", "markdown", "timers", "vault", "browser-vault"].map(name => join("client", name + ".ts"))] : []),
  join("tools", "webviewer-scenarios.mjs"),
  join("tools", "bases-scenarios.mjs"),
  join("tools", "bases-summary-scenarios.mjs"),
  join("tools", "recovery-scenarios.mjs"),
  join("tools", "audio-scenarios.mjs"),
  join("tools", "mermaid-scenarios.mjs"),
  ...(viewersOnly ? ["tools/viewer-scenarios.mjs", "tests/viewers.test.mjs", "client/image-view.ts", "client/viewer-views.ts", "client/media-policy.ts", "client/svg-sanitizer.ts", "client/pdf-engine.ts", "client/pdf-api.ts", "client/reading.ts", "client/workspace.ts"] : []),
  ...(viewerProofsOnly ? ["tools/viewer-proof-scenarios.mjs", "tools/cached-github-fixture.mjs", "tools/generate-viewer-fixtures.py", "tests/fixtures/viewers/manifest.json", "tests/fixtures/viewers/Split.avif", "tests/fixtures/viewers/Seek.webm", "client/image-view.ts", "client/viewer-views.ts", "client/media-policy.ts"] : []),
  join("tools", "math-embed-scenarios.mjs"),
  join("tools", "workspace-import-scenarios.mjs"),
  ...(workspaceTransitionOnly ? ["tools/workspace-transition-scenarios.mjs", "client/workspace.ts", "client/editor-host.ts", "tests/workspace-transition.test.mjs"] : []),
  ...(!community ? [join("shared", "core-plugins.json"), join("tools", "core-scenarios.mjs")] : []),
];
async function readArtifacts() {
  return Promise.all(artifactPaths.map(async path => ({ path, sha256: createHash("sha256").update(await readFile(join(root, path))).digest("hex") })));
}
let initialArtifacts = throughLauncher ? null : await readArtifacts();
let rescueReviewStateSeed;
if (rescueReviewStateOnly) {
  const { seedRescueReviewState } = await import("../../../tools/draft-rescue-review-state-scenarios.mjs");
  rescueReviewStateSeed = await seedRescueReviewState(join(root, ".runtime", "smoke-profile-" + rescueReviewStateProfile), vault);
}
let rescueReviewSeed;
if (rescueReviewOnly) {
  const { seedDraftRescueReview } = await import("../../../tools/draft-rescue-review-scenarios.mjs");
  rescueReviewSeed = await seedDraftRescueReview(join(root, ".runtime", "smoke-profile-" + rescueReviewProfile), vault);
}
let rescueInspectionSeed;
if (rescueInspectionOnly) {
  const { seedDraftRescueInspection } = await import("../../../tools/draft-rescue-inspection-scenarios.mjs");
  rescueInspectionSeed = await seedDraftRescueInspection(join(root, ".runtime", "smoke-profile-" + rescueInspectionProfile), vault);
}
let freshInterfaceFixture;
if (freshInterfaceOnly) {
  // This vault was created by mkdtemp above. Never remove a configuration directory supplied by a user.
  const ownedVault = resolve(vault), configuration = resolve(ownedVault, ".obsidian");
  assert.equal(dirname(ownedVault), resolve(root, ".runtime"));
  assert.match(basename(ownedVault), /^smoke-vault-/);
  assert.equal(dirname(configuration), ownedVault);
  assert.equal(relative(ownedVault, configuration), ".obsidian");
  assert.equal((await stat(configuration)).isDirectory(), true);
  await rm(configuration, { recursive: true });
  await assert.rejects(stat(configuration), { code: "ENOENT" });
  freshInterfaceFixture = { ownedVault, configuration, absentBeforeLaunch: true, freshOwnedProfile: true };
}
const nativeSmokeDeadlineMs = editorChromeOnly || searchResultsMenuOnly || tabGroupMenuOnly || nativeFileActionsOnly || fileMoveOnly ? 300000 : 90000;
const nativeSmokeEnvironment = { ...process.env };
if (editorChromeOnly || searchResultsMenuOnly || tabGroupMenuOnly || nativeFileActionsOnly || fileMoveOnly) { nativeSmokeEnvironment.SLOPSIDIAN_SMOKE_DEADLINE_MS = String(nativeSmokeDeadlineMs); }
else { delete nativeSmokeEnvironment.SLOPSIDIAN_SMOKE_DEADLINE_MS; }
if(nativeFileActionsOnly||fileMoveOnly)nativeSmokeEnvironment.SLOPSIDIAN_NATIVE_FILE_SHELL_RECORD="1";
let child = spawn(executable, arguments_, { cwd: root, env: nativeSmokeEnvironment, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
let exited = once(child, "exit");
let log = "";
let sessionLog = "";
let endpoint;
let vaultEndpoint;
function collectOutput() {
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding("utf8");
    stream.on("data", text => {
      log += text;
      sessionLog += text;
      const match = sessionLog.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
      if (match) {
        endpoint = `http://127.0.0.1:${match[1]}`;
      }
      const vaultReady = sessionLog.match(/^VAULT_READY (http:\/\/127\.0\.0\.1:\d+)/m);
      if (vaultReady) { vaultEndpoint = vaultReady[1]; }
    });
  }
}
collectOutput();
let socket;
let mainDocumentLoader = null;
let loadedDocumentLoader = null;
let reloadDocumentLoader = null;
let id = 0;
const pending = new Map();
const dialogs = [];
let dialogOpen = false;
const browserErrors = [];
const consoleErrors = [];
const appearanceRequests = [];
const shutdownConsoleCandidates = [];
const expectedShutdownErrors = new Set();
let closingLauncherPid = null;
const recentCommands = [];
let report = { status: "failed", scope: community ? "legacy-community-and-workspace" : propertiesOnly ? "properties-runtime" : filesOnly ? "file-operations-runtime" : graphsOnly ? "graphs-runtime" : canvasesOnly ? "canvas-runtime" : previewsOnly ? "page-preview-runtime" : editingToolsOnly ? "editing-tools-runtime" : formatsOnly ? "format-conversion-runtime" : composerOnly ? "note-composition-runtime" : menusOnly ? "menu-api-runtime" : discoveryOnly ? "discovery-runtime" : editorChromeOnly ? "editor-chrome-runtime" : "implemented-core-foundations", communityPluginsTested: community, startedAt: new Date().toISOString(), vault, launcherPid: child.pid, launchMode: throughLauncher ? "build-and-run.cmd" : "electron", startupMode: throughChooser ? "vault-chooser" : "explicit-vault", checks: [], coreChecks: [], processes: [] };
if (documentActionsOnly) { report.scope = "document-actions-and-defaults-runtime"; }
if (tableFileControlsOnly) { report.scope = "table-file-controls-runtime"; }
if (basesInlineAuthoringOnly) { report.scope = "bases-inline-authoring-runtime"; }
if (originalUiBaseline) { report.originalUiBaseline = originalUiBaseline; }
report.inputEnvironment = "Windows occlusion and renderer/timer background throttling disabled in disposable UI processes, including restarts; production launch is unchanged.";
report.nativeSmokeDeadline = { configuredMilliseconds: nativeSmokeDeadlineMs, defaultMilliseconds: 90000, editorChromeOverride: editorChromeOnly, searchResultsOverride: searchResultsMenuOnly, tabGroupOverride: tabGroupMenuOnly, nativeFileOverride: nativeFileActionsOnly, fileMoveOverride: fileMoveOnly };
if (suggestionsOnly) { report.scope = "plugin-suggestions-runtime"; }
if (editorImprovementsOnly) { report.scope = "editor-improvements-runtime"; }
if (presentationStructureLayoutOnly) { report.scope = "presentation-structure-layout-runtime"; }
if (groupsCrossPropertiesArrangeOnly) { report.scope = "groups-cross-properties-arrange-runtime"; }
if (summariesTransfersBackgroundsOnly) { report.scope = "summaries-transfers-backgrounds-runtime"; }
if (formulasFlowTablesOnly) { report.scope = "formulas-flow-tables-runtime"; }
if (filtersPositionFormattingOnly) { report.scope = "filters-position-formatting-runtime"; }
if (configMultilineExportOnly) { report.scope = "config-multiline-export-runtime"; }
if (viewsScaleLinksOnly) { report.scope = "views-scale-links-runtime"; }
if (navigationCreationOnly) { report.scope = "navigation-creation-runtime"; }
if (editableDataOnly) { report.scope = "editable-data-runtime"; }
if (visualAuthoringOnly) { report.scope = "visual-authoring-runtime"; }
if (exportHandoffHistoryOnly) { report.scope = "export-handoff-history-runtime"; }
if (inlineStructureAudioOnly) { report.scope = "inline-structure-audio-runtime"; }
if (embedsTypedBulkOnly) { report.scope = "embeds-typed-bulk-runtime"; }
if (cardsAudioBulkOnly) { report.scope = "cards-audio-bulk-runtime"; }
if (viewsInputsOnly) { report.scope = "views-and-inputs-runtime"; }
if (authoringControlsOnly) { report.scope = "authoring-controls-runtime"; }
if (richEditingOnly) { report.scope = "rich-editing-runtime"; }
if (structuredRecoveryOnly) { report.scope = "structured-recovery-runtime"; }
if (workflowControlsOnly) { report.scope = "workflow-controls-runtime"; }
if (propertiesReadingOnly) { report.scope = "properties-reading-runtime"; }
if (authoringTransfersOnly) { report.scope = "authoring-transfers-runtime"; }
if (noteManagementOnly) { report.scope = "note-management-runtime"; }
if (authoringOrganizationOnly) { report.scope = "authoring-organization-runtime"; }
if (linkAuthoringOnly) { report.scope = "link-authoring-runtime"; }
if (noteContinuityOnly) { report.scope = "note-continuity-runtime"; }
if (markdownPolishOnly) { report.scope = "markdown-polish-runtime"; }
if (markdownInteractionOnly) { report.scope = "markdown-interaction-runtime"; }
if (editorAssistanceOnly) { report.scope = "editor-assistance-runtime"; }
if (noteNavigationOnly) { report.scope = "note-navigation-runtime"; }
if (readingToolsOnly) { report.scope = "reading-tools-runtime"; }
if (noteWorkflowsOnly) { report.scope = "note-workflows-runtime"; }
if (editorWorkflowsOnly) { report.scope = "editor-workflows-runtime"; }
if (readingDiscoveryOnly) { report.scope = "reading-discovery-runtime"; }
if (editorProductivityOnly) { report.scope = "editor-productivity-runtime"; }
if (noteAuthoringOnly) { report.scope = "note-authoring-runtime"; }
if (modalFocusOnly) { report.scope = "shared-modal-keyboard-accessibility"; }
if (settingsWorkflowOnly) { report.scope = "settings-search-window-workflow"; }
if (attachmentsOnly) { report.scope = "shared-note-attachment-import"; }
if (autosaveOnly) { report.scope = "safe-markdown-autosave"; }
if (modalLayoutOnly) { report.scope = "shared-modal-viewport-layout"; }
if (draftRescueOnly) { report.scope = "desktop-interrupted-host-markdown-rescue"; }
if (rescueReviewOnly) { report.scope = "desktop-previous-session-rescue-review"; }
if (rescueInspectionOnly) { report.scope = "desktop-markdown-rescue-copy-inspection"; }
if (rescueReviewStateOnly) { report.scope = "desktop-remembered-rescue-folder-reviews"; }
if (persistentDraftsOnly) { report.scope = persistentDraftsDiagnosticOnly ? "desktop-non-markdown-draft-diagnostic-only" : "desktop-persistent-markdown-draft-recovery"; }
if (renderersOnly) { report.scope = "markdown-postprocessors-runtime"; }
if (coreVerificationOnly) { report.scope = "core-verification-targets"; report.verificationTargets = coreVerificationTargets; }
if (coreStatusOnly) { report.scope = "core-verification-status-ui"; }
if (diagnosticsOnly) { report.scope = "persistent-error-logging"; }
if (tabMovementOnly) { report.scope = groupsPopoutsOnly ? (nativeOsDragOnly ? "workspace-groups-popouts-native-os-drag" : process.env.SLOPSIDIAN_GROUPS_POPOUTS_ONLY === "forced-close" ? "workspace-groups-popouts-forced-close-diagnostic" : process.env.SLOPSIDIAN_GROUPS_POPOUTS_ONLY === "barrier" ? "workspace-groups-popouts-barrier-diagnostic" : "workspace-groups-popouts") : historyOnly ? "workspace-history" : dockingOnly ? "workspace-docking" : "workspace-tab-movement"; }
if (bookmarksOnly) { report.scope = "bookmarks-workflows"; }
if (discoveryPanesOnly) { report.scope = "discovery-workspace-panes"; }
if (appearanceOnly) { report.scope = appearanceCatalogOnly ? "diagnostic-appearance-catalog" : appearanceWatchOnly ? "diagnostic-appearance-watcher" : appearanceThemesOnly ? "reviewed-theme-management" : appearanceResourcesOnly ? "local-appearance-resources" : "shared-appearance-workflows"; }
if (backlinkPanesOnly) { report.scope = "backlink-workspace-panes"; }
if (githubIndexUiOnly) { report.scope = "github-cached-index-dialog"; }
if (nativeRecentsOnly) { report.scope = "native-recent-vaults"; report.nativeRecentsProfile = nativeRecentsProfile; }
if (originalFloatingOnly) { report.scope = "original-floating-workspace-import"; report.originalFloatingProfile = originalFloatingProfile; }
if (outlinePanesOnly) { report.scope = "outline-workspace-panes"; }
if (searchPanesOnly) { report.scope = "search-workspace-panes"; }
if (fileExplorerOnly) { report.scope = "file-explorer-workspace-panes"; }
if (navigationControlsOnly) {
  report.scope = freshInterfaceOnly ? "fresh-interface-startup" : "navigation-controls-and-empty-startup";
  if(windowMenusOnly){report.scope="contextual-file-and-tab-windows";}
  if(tabCloseMenusOnly){report.scope="pin-aware-bulk-tab-closing";}
  if(viewImageMenusOnly){report.scope="contextual-graph-screenshot-and-canvas-images";}
  if(webPaneMenusOnly){report.scope="contextual-native-web-viewer-pane-menus";}
  if(webHistoryPaneMenusOnly){report.scope="contextual-native-web-history-pane-menus";}
  if (freshInterfaceOnly) { report.freshInterfaceFixture = freshInterfaceFixture; }
  else { report.navigationFixture = { existingObsidianLayoutSeeded: false, slopsidianLayoutSeeded: false, freshOwnedProfile: true }; }
}
if (folderOperationsOnly) { report.scope = "folder-operations-explorer-dialogs"; }
if (systemTrashOnly) { report.scope = "windows-system-trash-connected-app-and-shell-restore"; }
if (workspaceStartupOnly) { report.scope = "workspace-startup-import"; }
if (paneResizeOnly) { report.scope = "workspace-pane-resizing"; }
if (communityInstallOnly) { report.scope = "community-catalog-install-update-uninstall"; }
if (tagsOnly) { report.scope = "native-shaped-tag-rendering"; }
if (templaterOnly) { Object.assign(report, { scope: "actual-templater-runtime", communityPluginsTested: true }); }
if (excalidrawOnly) { Object.assign(report, { scope: "actual-excalidraw-runtime", communityPluginsTested: true }); }
if (reportedPluginsOnly) { Object.assign(report, { scope: "reported-community-plugin-startup", communityPluginsTested: true }); }
if (additionalPluginsOnly) { Object.assign(report, { scope: "additional-example-plugin-startup", communityPluginsTested: true }); }
report.windowExecution = { mode: foregroundSmoke ? "foreground" : "background", offscreenRendering: !foregroundSmoke, nativeWindowFocusTested: foregroundSmoke, rendererFocusEmulation: !foregroundSmoke, suppressedActivations: 0 };
let stoppedSession;

function command(method, params = {}) {
  if (!foregroundSmoke && method === "Page.bringToFront") { report.windowExecution.suppressedActivations++; return Promise.resolve({}); }
  if (method === "Page.reload") {
    assert.ok(mainDocumentLoader, "The current desktop document must be known before reloading.");
    reloadDocumentLoader = mainDocumentLoader;
  }
  recentCommands.push({ method, expression: params.expression?.slice(0, 300), key: params.key });
  if (recentCommands.length > 20) {
    recentCommands.shift();
  }
  const requestId = ++id;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(requestId);
      reject(new Error(`CDP timed out: ${method}`));
    }, 10000);
    pending.set(requestId, { resolve, reject, timer });
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
}
async function evaluate(expression) {
  const response = await command("Runtime.evaluate", { expression: `(()=>{
    const result=(0,eval)(${JSON.stringify(expression)});
    if(result&&typeof result.then==="function"){
      // CDP can collect a pending promise unless the page retains it until settlement.
      const retained=globalThis.slopsidianSmokePromises??=new Set();
      retained.add(result);
      result.then(()=>retained.delete(result),()=>retained.delete(result));
    }
    return result;
  })()`, awaitPromise: true, returnByValue: true });
  assert.ok(!response.exceptionDetails, response.exceptionDetails?.exception?.description ?? response.exceptionDetails?.text);
  return response.result.value;
}
async function waitFor(predicate, label, timeout = 20000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline && child.exitCode === null) {
    if (await predicate()) {
      return;
    }
    await delay(100);
  }
  throw new Error(`Timed out waiting for ${label}`);
}
if (audioOnly) { Object.assign(report, { scope: "audio-recorder-runtime", syntheticAudioOnly: true, physicalMicrophoneTested: false }); }
if (mermaidOnly) { report.scope = "mermaid-runtime"; }
if (viewersOnly) { report.scope = "attachment-viewers"; }
if (viewerProofsOnly) { report.scope = "attachment-viewer-proofs"; }
if (mathEmbedsOnly) { report.scope = "math-embeds-runtime"; }
if (configurationLifecycleOnly) { report.scope = "configuration-lifecycle-runtime"; }
if (outgoingOnly) { report.scope = outgoingPanesOnly ? "outgoing-workspace-panes" : "outgoing-runtime"; }
if (workspacesOnly) { report.scope = "workspace-import-runtime"; }
if (baseSummariesOnly) { report.scope = "bases-summaries-runtime"; }
if (syntheticAudio) { Object.assign(report, { syntheticAudioOnly: true, physicalMicrophoneTested: false }); }
async function handleDialog(accept, type = "confirm") {
  await waitFor(() => dialogOpen, "actual Canvas discard confirmation");
  assert.equal(dialogs.at(-1).type, type, "The action must present its expected native confirmation.");
  await command("Page.handleJavaScriptDialog", { accept });
}
async function checkAudioWorkflows() {
  const { checkAudio } = await import("../../../tools/audio-scenarios.mjs");
  await checkAudio({
    directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report, restart: restartDesktop,
    afterReload: () => waitForDesktopReady("Audio desktop restart"),
    capture: async () => {
      const screenshot = await command("Page.captureScreenshot", { format: "png" });
      await writeFile(join(evidence, "audio-desktop.png"), Buffer.from(screenshot.data, "base64"));
    },
  });
}
async function checkMathEmbedWorkflows() {
  const { checkMathEmbeds } = await import("../../../tools/math-embed-scenarios.mjs");
  await checkMathEmbeds({
    directory: vault, evaluate, command, wait: waitExpression, report, restart: restartDesktop,
    afterReload: () => waitForDesktopReady("Math embeds desktop restart"),
    capture: async () => {
      const screenshot = await command("Page.captureScreenshot", { format: "png" });
      await writeFile(join(evidence, "math-embeds-desktop.png"), Buffer.from(screenshot.data, "base64"));
    },
  });
}
async function checkMermaidWorkflows() {
  const { checkMermaid } = await import("../../../tools/mermaid-scenarios.mjs");
  await checkMermaid({
    directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
    afterReload: () => waitForDesktopReady("Mermaid desktop restart"),
    capture: async () => {
      const screenshot = await command("Page.captureScreenshot", { format: "png" });
      await writeFile(join(evidence, "mermaid-desktop.png"), Buffer.from(screenshot.data, "base64"));
    },
  });
}
async function checkOutgoingWorkflows() {
  if (outgoingPanesOnly) {
    const { checkOutgoingPanes } = await import("../../../tools/outgoing-pane-scenarios.mjs");
    await checkOutgoingPanes({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report,
      restart: async prepare => { await restartDesktop(prepare); await waitForDesktopReady("Outgoing pane restart"); },
      afterReload: () => waitForDesktopReady("Outgoing local return"),
      capture: async mode => { const shot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "outgoing-panes-" + mode + "-desktop.png"), Buffer.from(shot.data, "base64")); },
    });
    return;
  }
  const { checkOutgoingLinks } = await import("../../../tools/outgoing-scenarios.mjs");
  await checkOutgoingLinks({
    directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
    afterReload: () => waitForDesktopReady("Outgoing/image desktop restart"),
    capture: async () => {
      const screenshot = await command("Page.captureScreenshot", { format: "png" });
      await writeFile(join(evidence, "outgoing-desktop.png"), Buffer.from(screenshot.data, "base64"));
    },
  });
}
async function checkEditorChromeWorkflows() {
  const tools = {
    directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
    persistEvidence: async (label, value) => {
      assert.match(label, /^[a-z0-9_.-]+\.json$/i); const path = join(evidence, "bases-inline-authoring-" + process.pid + "-" + label);
      await writeFile(path, JSON.stringify(value, null, 2) + "\n", { flag: "wx" }); return { path };
    },
    connectSettingsTarget: async () => {
      const { connectSettingsTarget } = await import("../../../tools/settings-target.mjs");
      return connectSettingsTarget(endpoint, { background: !foregroundSmoke });
    },
    afterReload: () => waitForDesktopReady("editor-chrome desktop restart"),
    capture: async (label, options) => {
      if (label) assert.match(label, /^[a-z0-9-]+$/);
      const screenshot = await (options?.command ?? command)("Page.captureScreenshot", { format: "png" });
      await writeFile(join(evidence, (basesInlineAuthoringOnly ? "bases-inline-authoring" : tableFileControlsOnly ? "table-file-controls" : documentActionsOnly ? "document-actions" : "editor-chrome") + (label ? "-" + label : "") + "-desktop.png"), Buffer.from(screenshot.data, "base64"));
    },
  };
  if (basesInlineAuthoringOnly) {
    const { checkBasesInlineAuthoring } = await import("../../../tools/bases-inline-authoring-scenarios.mjs");
    const { checkBasesControls } = await import("../../../tools/bases-controls-scenarios.mjs");
    const inline = await checkBasesInlineAuthoring(tools); assert.equal(inline.length, 8); report.checks.push(...inline);
    const compact = await checkBasesControls(tools); assert.equal(compact.length, 7); report.checks.push(...compact); return;
  }
  if (tableFileControlsOnly) {
    for (const [module, name] of [["./bases-controls-scenarios.mjs", "checkBasesControls"], ["./file-copy-scenarios.mjs", "checkFileCopyActions"], ["./file-policy-image-scenarios.mjs", "checkFilePolicyImages"], ["./table-authoring-scenarios.mjs", "checkTableAuthoring"]]) {
      const scenario = await import(module); await scenario[name](tools);
    }
    return;
  }
  if (documentActionsOnly) {
    for (const [module, name] of [["./linked-view-scenarios.mjs", "checkLinkedViewActions"], ["./settings-defaults-scenarios.mjs", "checkSettingsDefaults"], ["./editor-input-scenarios.mjs", "checkEditorInput"]]) {
      const scenario = await import(module); await scenario[name](tools);
    }
    return;
  }
  const { checkEditorChrome, checkEditorModes } = await import("../../../tools/editor-chrome-scenarios.mjs");
  await checkEditorChrome(tools);
  await checkEditorModes(tools);
  const { checkCodeControls } = await import("../../../tools/ribbon-code-scenarios.mjs");
  await checkCodeControls(tools);
}

async function checkPluginSuggestionWorkflows() {
  const { checkPluginSuggestions } = await import("../../../tools/suggestion-scenarios.mjs");
  await checkPluginSuggestions({
    directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
    afterReload: () => waitForDesktopReady("plugin-suggestions desktop restart"),
    capture: async () => {
      const screenshot = await command("Page.captureScreenshot", { format: "png" });
      await writeFile(join(evidence, "suggestions-desktop.png"), Buffer.from(screenshot.data, "base64"));
    },
  });
}

async function checkMarkdownProcessorWorkflows() {
  const { checkMarkdownProcessors } = await import("../../../tools/renderer-scenarios.mjs");
  await checkMarkdownProcessors({
    directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
    afterReload: () => waitForDesktopReady("Markdown processor desktop restart"),
  });
}

async function checkBaseSummaryWorkflows() {
  const { checkBaseSummaries } = await import("../../../tools/bases-summary-scenarios.mjs");
  await checkBaseSummaries({
    directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
    afterReload: () => waitForDesktopReady("Bases summaries desktop restart"),
    capture: async () => {
      const screenshot = await command("Page.captureScreenshot", { format: "png" });
      await writeFile(join(evidence, "bases-summaries-desktop.png"), Buffer.from(screenshot.data, "base64"));
    },
  });
}
async function waitExpression(expression, label) {
  await waitFor(() => evaluate(`(async()=>Boolean(await (${expression})))()`), label);
}
async function waitForDesktopReady(label) {
  if (reloadDocumentLoader !== null) {
    const previous = reloadDocumentLoader;
    await waitFor(() => mainDocumentLoader !== previous && loadedDocumentLoader === mainDocumentLoader, label + " fresh document");
    report.rendererReloads ??= [];
    report.rendererReloads.push({ previousLoader: previous, loader: mainDocumentLoader });
    reloadDocumentLoader = null;
  }
  await waitExpression('document.readyState==="complete"&&document.querySelector("main[data-ready=true]")&&globalThis.app?.workspace.layoutReady&&!app.changingVault', label);
}
async function click(selector, modifiers = 0) {
  const encoded = JSON.stringify(selector);
  await command("Page.bringToFront");
  await waitExpression(`(()=>{const element=document.querySelector(${encoded});const modal=document.querySelector("dialog[open]");return element&&!element.disabled&&element.checkVisibility()&&element.getBoundingClientRect().width>0&&element.getBoundingClientRect().height>0&&(!modal||element.closest("dialog")===modal)})()`, selector);
  const point = await evaluate(`(()=>{
    const element=document.querySelector(${encoded});
    element.scrollIntoView({block:"nearest",inline:"nearest"});
    const bounds=Array.from(element.getClientRects()).find(rect=>rect.width>0&&rect.height>0);
    if(!bounds){throw new Error("The click target has no visible client rect.");}
    const x=bounds.left+bounds.width/2,y=bounds.top+bounds.height/2;
    const hit=document.elementFromPoint(x,y);
    return {x,y,reachable:hit===element||element.contains(hit),hit:hit?.outerHTML.slice(0,300)};
  })()`);
  assert.ok(point.reachable, `Cannot reach ${selector}: ${point.hit}`);
  await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
  await command("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", clickCount: 1, modifiers });
  await command("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", clickCount: 1, modifiers });
}
async function press(key, code, windowsVirtualKeyCode, modifiers = 0) {
  await command("Page.bringToFront");
  await command("Input.dispatchKeyEvent", { type: "rawKeyDown", key, code, windowsVirtualKeyCode, modifiers });
  await command("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode, modifiers });
}
async function runCommand(id) {
  const name = await evaluate(`app.commands.listCommands().find(command=>command.id===${JSON.stringify(id)})?.name`);
  assert.equal(typeof name, "string", `Command ${id} is registered`);
  await press("p", "KeyP", 80, 2);
  await waitExpression('document.querySelector("#desktop-picker")?.open', "command palette opened using Ctrl+P");
  await command("Input.insertText", { text: name });
  await click(`[data-command-id="${id}"]`);
  await waitExpression('!document.querySelector("#desktop-picker").open', "command selected");
}
async function communitySettings() {
  if (!await evaluate('document.querySelector("#settings-dialog").open')) {
    await click("#open-settings");
  }
  await waitExpression('document.querySelector("#settings-dialog").open', "community settings dialog");
  await click("#community-plugins-tab");
}
async function togglePlugin(id, loaded) {
  await communitySettings();
  if (await evaluate(`Boolean(app.plugins.getPlugin(${JSON.stringify(id)}))`) !== loaded) { await click(`[data-toggle-plugin="${id}"]`); }
  await waitExpression(`!app.plugins.isManaging&&document.querySelector('.plugin-card[data-plugin-id="${id}"]').dataset.loaded===${JSON.stringify(String(loaded))}`, `${id} ${loaded ? "enabled" : "disabled"}`);
  await closeSettings();
}
async function closeSettings() {
  await click(".settings-close");
  await waitExpression('!document.querySelector("#settings-dialog").open', "settings closed");
}
async function createNote(name) {
  await click("#new-note");
  await waitExpression('document.querySelector("#new-note-dialog").open', "new-note dialog");
  await evaluate('document.querySelector("#new-note-name").focus();document.querySelector("#new-note-name").select()');
  await command("Input.insertText", { text: name });
  await click("#create-note");
  await waitExpression(`app.current?.file.path===${JSON.stringify(name.replaceAll("\\", "/"))}&&!document.querySelector("#new-note-dialog").open`, `created ${name}`);
}
async function focusEditor() {
  await evaluate('document.querySelector(".workspace-tabs.mod-active .workspace-leaf:not([hidden]) .cm-content[contenteditable=true]").focus()');
}
async function fillInput(selector, text) {
  const encoded = JSON.stringify(selector);
  await evaluate(`document.querySelector(${encoded}).focus();document.querySelector(${encoded}).select()`);
  await command("Input.insertText", { text });
}
async function fileEquals(path, expected) {
  try {
    const actual = await readFile(path);
    return Buffer.isBuffer(expected) ? actual.equals(expected) : actual.toString("utf8") === expected;
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
    return false;
  }
}

async function checkCoreWorkflows() {
  const {checkCoreFoundations}=await import("../../../tools/core-foundation-scenarios.mjs");
  await checkCoreFoundations({createNote,focusEditor,command,waitExpression,click,evaluate,report,runCommand,press,waitFor,fileEquals,vault,restartDesktop,waitForDesktopReady,originalWorkspace,communityConfiguration,evidence,throughChooser});
}

async function connectDesktop() {
  await waitFor(async () => Boolean(endpoint && vaultEndpoint), "desktop debugging and vault endpoints");
  let target;
  await waitFor(async () => {
    const targets = await (await fetch(endpoint + "/json/list")).json();
    target = targets.find(item => item.type === "page" && item.url.startsWith(vaultEndpoint + "/"));
    return Boolean(target);
  }, "Blazor page");
  mainDocumentLoader = null;
  loadedDocumentLoader = null;
  reloadDocumentLoader = null;
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await once(socket, "open");
  socket.addEventListener("message", event => {
    if (event.currentTarget !== socket) { return; }
    const message = JSON.parse(event.data);
    errorAudit.onEvent(message);
    if (appearanceOnly && message.method === "Network.requestWillBeSent") { appearanceRequests.push(message.params.request.url); }
    if (message.method === "Page.frameNavigated" && !message.params.frame.parentId) {
      mainDocumentLoader = message.params.frame.loaderId;
    }
    if (message.method === "Page.loadEventFired") { loadedDocumentLoader = mainDocumentLoader; }
    if (message.method === "Page.javascriptDialogOpening") {
      dialogOpen = true;
      dialogs.push(message.params);
    }
    if (message.method === "Page.javascriptDialogClosed") { dialogOpen = false; }
    if (message.method === "Runtime.exceptionThrown") {
      browserErrors.push(message.params.exceptionDetails);
    }
    if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
      const text = message.params.args.map(argument => argument.description ?? argument.value ?? argument.type).join(" ").slice(0, 6000);
      consoleErrors.push(text);
      const blazorFrame = message.params.stackTrace?.callFrames.find(frame => frame.url.startsWith(vaultEndpoint + "/_framework/") && /\/blazor\.web(?:\.[a-z0-9]+)?\.js$/i.test(frame.url));
      const frameworkMessage = /^\[\d{4}-\d\d-\d\dT[\d:.]+Z\] Error: (.*)$/.exec(text)?.[1];
      const knownTransportStop = frameworkMessage === "Connection disconnected with error 'Error: WebSocket closed with status code: 1006 (no reason given).'."
        || frameworkMessage === "Failed to start the transport 'WebSockets': Error: WebSocket failed to connect. The connection could not be found on the server, either the endpoint may not be a SignalR endpoint, the connection ID is not present on the server, or there is a proxy blocking WebSockets. If you have multiple servers check that sticky sessions are enabled.";
      if (additionalPluginsOnly && closingLauncherPid === child.pid && blazorFrame && knownTransportStop) {
        shutdownConsoleCandidates.push({ text, launcherPid: closingLauncherPid, source: blazorFrame });
      }
      if (excalidrawOnly || reportedPluginsOnly || additionalPluginsOnly) {
        report.consoleErrorDetails ??= [];
        report.consoleErrorDetails.push({ args: message.params.args, stackTrace: message.params.stackTrace });
      }
    }
    if (message.method === "Runtime.consoleAPICalled" && message.params.type === "warning" && additionalPluginsOnly) {
      report.consoleWarningDetails ??= [];
      report.consoleWarningDetails.push({ args: message.params.args, stackTrace: message.params.stackTrace });
    }
    const entry = pending.get(message.id);
    if (!entry) {
      return;
    }
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) {
      entry.reject(new Error(JSON.stringify(message.error)));
    } else {
      entry.resolve(message.result);
    }
  });
  await command("Page.enable");
  const { frameTree } = await command("Page.getFrameTree");
  mainDocumentLoader ??= frameTree.frame.loaderId;
  await command("Runtime.enable");
  await command("Emulation.setFocusEmulationEnabled", { enabled: !foregroundSmoke });
  const traceKeys = 'globalThis.smokeKeys=[];window.addEventListener("keydown",event=>globalThis.smokeKeys.push({key:event.key,ctrl:event.ctrlKey,prevented:event.defaultPrevented,changing:globalThis.app?.changingVault,dirty:globalThis.app?.dirty,length:globalThis.app?.workspace.activeLeaf.view.editor?.cm.state.doc.length,modal:document.querySelector("dialog[open]")?.id,focus:document.activeElement?.className}),{capture:true})';
  await command("Page.addScriptToEvaluateOnNewDocument", { source: traceKeys });
  await waitForDesktopReady("interactive Blazor editor");
  initialArtifacts ??= await readArtifacts();
  await evaluate(traceKeys);
}

async function interruptBackend() {
  assert.equal(draftRescueOnly, true);
  assert.equal(process.platform, "win32", "Owned-host interruption is a Windows acceptance scenario.");
  const hostPid = Number(sessionLog.match(/^DOTNET_HOST_PID (\d+)\r?$/m)?.[1]);
  assert.ok(Number.isSafeInteger(hostPid) && hostPid > 0 && hostPid !== process.pid && hostPid !== child.pid);
  assert.equal(Number(sessionLog.match(/^ELECTRON_HOST_PID (\d+)\r?$/m)?.[1]), child.pid);
  assert.equal(child.exitCode, null);
  const dll = join(root, "src", "RonSijm.Slopsidian", "bin", "Debug", "net10.0", "RonSijm.Slopsidian.dll");
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$ownedHost = Get-CimInstance Win32_Process -Filter 'ProcessId = " + hostPid + "'",
    "if (!$ownedHost -or $ownedHost.ParentProcessId -ne " + child.pid + ") { throw 'The host is not owned by this Electron run.' }",
    "if ($ownedHost.Name -ne 'dotnet.exe' -or !$ownedHost.CommandLine -or $ownedHost.CommandLine.IndexOf(" + quote(dll) + ", [StringComparison]::OrdinalIgnoreCase) -lt 0) { throw 'The host does not run the isolated candidate DLL.' }",
    "Stop-Process -Id " + hostPid + " -Force -ErrorAction Stop",
    "[pscustomobject]@{pid=" + hostPid + ";parentPid=" + child.pid + ";verified=$true} | ConvertTo-Json -Compress",
  ].join("\n");
  const { stdout } = await promisify(execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true, timeout: 10000 });
  const result = JSON.parse(stdout.trim());
  assert.equal(result.pid, hostPid);
  assert.equal(result.parentPid, child.pid);
  assert.equal(result.verified, true);
  return result;
}

async function stopDesktop() {
  if (stoppedSession) {
    return stoppedSession;
  }
  if (socket?.readyState === WebSocket.OPEN) {
    if (dialogOpen) {
      await command("Page.handleJavaScriptDialog", { accept: false });
    }
    dialogs.length = 0;
    try { if (await evaluate("typeof slopsidianDiagnostics!==\"undefined\"")) { await errorAudit.flush(evaluate); } } catch (error) { (report.errorLogFlushFailures ??= []).push(error.stack); }
    closingLauncherPid = child.pid;
    socket.send(JSON.stringify({ id: ++id, method: "Browser.close" }));
  }
  const [code, signal] = await exited;
  await errorAudit.drain(socket);
  socket?.close();
  stoppedSession = {
    launcherPid: child.pid,
    electronPid: Number(sessionLog.match(/ELECTRON_HOST_PID (\d+)/)?.[1]),
    dotnetPid: Number(sessionLog.match(/DOTNET_HOST_PID (\d+)/)?.[1]),
    exitCode: code,
    exitSignal: signal,
    deadlineExpired: sessionLog.includes("smoke deadline expired"),
  };
  if (code === 0 && signal === null && !stoppedSession.deadlineExpired && sessionLog.includes("Application is shutting down...")) {
    const accepted = shutdownConsoleCandidates.filter(entry => entry.launcherPid === child.pid);
    accepted.forEach(entry => expectedShutdownErrors.add(entry.text));
    report.controlledShutdownConsoleErrors ??= [];
    report.controlledShutdownConsoleErrors.push(...accepted.map(entry => ({ ...entry, exitCode: code, exitSignal: signal, reason: "Exact local Blazor transport log after requested Browser.close and before a verified graceful owned-backend exit." })));
  }
  closingLauncherPid = null;
  report.processes.push(stoppedSession);
  return stoppedSession;
}

async function restartDesktop(afterStop) {
  assert.deepEqual(await readArtifacts(), initialArtifacts, "Candidate artifacts changed during the desktop scenario; rerun against a stable build.");
  const stopped = await stopDesktop();
  assert.equal(stopped.exitCode, 0, log);
  assert.equal(stopped.exitSignal, null);
  assert.equal(stopped.deadlineExpired, false);
  if (afterStop) { await afterStop(); }
  await launchDesktop();
}

// Forced process-tree termination: no renderer unload, leave guard or graceful drain runs, like a crash or power-cut of the app.
async function crashDesktop() {
  assert.equal(persistentDraftsOnly, true);
  const pid = child.pid, electronPid = Number(sessionLog.match(/ELECTRON_HOST_PID (\d+)/)?.[1]), dotnetPid = Number(sessionLog.match(/DOTNET_HOST_PID (\d+)/)?.[1]);
  assert.ok(Number.isSafeInteger(pid) && pid > 0 && pid !== process.pid);
  await promisify(execFile)("taskkill.exe", ["/PID", String(pid), "/T", "/F"], { windowsHide: true });
  const [code, signal] = await exited;
  socket?.close();
  const crashed = { launcherPid: pid, electronPid, dotnetPid, forcedTermination: true, exitCode: code, exitSignal: signal };
  report.processes.push(crashed);
  stoppedSession = undefined;
  await launchDesktop();
  return crashed;
}

async function launchDesktop() {
  endpoint = undefined;
  vaultEndpoint = undefined;
  sessionLog = "";
  stoppedSession = undefined;
  child = spawn(join(root, "node_modules", "electron", "dist", "electron.exe"), [join(root,"desktop","main.cjs"), ...inputEnvironmentArguments, ...(appearanceOnly ? ["--smoke-profile=" + appearanceProfile] : []), ...(hotkeysSecretsOnly ? ["--smoke-profile=" + hotkeysSecretsProfile] : []), ...(discoveryPanesOnly ? ["--smoke-profile=" + discoveryPanesProfile] : []), ...(bookmarksOnly ? ["--smoke-profile=" + bookmarksProfile] : []), ...(attachmentsOnly ? ["--smoke-profile=" + attachmentsProfile] : []), ...(autosaveOnly ? ["--smoke-profile=" + autosaveProfile] : []), ...(draftRescueOnly ? ["--smoke-profile=" + draftRescueProfile] : []), ...(rescueReviewOnly ? ["--smoke-profile=" + rescueReviewProfile] : []), ...(rescueInspectionOnly ? ["--smoke-profile=" + rescueInspectionProfile] : []), ...(rescueReviewStateOnly ? ["--smoke-profile=" + rescueReviewStateProfile] : []), ...(persistentDraftsOnly ? ["--smoke-profile=" + persistentDraftsProfile] : []), "--smoke", errorRun, ...(navigationControlsOnly ? ["--smoke-profile=navigation-controls-" + Date.now()] : []), ...(configurationLifecycleOnly ? ["--smoke-profile=configuration-lifecycle"] : outgoingOnly ? ["--smoke-profile=outgoing"] : workspacesOnly ? ["--smoke-profile=workspaces"] : mermaidOnly ? ["--smoke-profile=mermaid"] : audioOnly ? ["--smoke-profile=audio"] : recoveryOnly ? ["--smoke-profile=recovery"] : baseSummariesOnly ? ["--smoke-profile=bases-summaries"] : basesOnly ? ["--smoke-profile=bases"] : []), ...(syntheticAudio ? ["--smoke-audio"] : []), `--vault=${vault}`, "--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0"], { cwd: root, env: nativeSmokeEnvironment, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  exited = once(child, "exit");
  collectOutput();
  await connectDesktop();
}

try {
  await connectDesktop();
  if (throughChooser) {
    await waitExpression('document.querySelector("#vault-dialog").open&&!document.querySelector("main").getAttribute("aria-busy").includes("true")', "startup vault chooser without --vault");
    assert.equal(await evaluate("app.vault.rootPath"), null);
    assert.equal(await evaluate('document.querySelector("#cancel-vault-selection").hidden'), true);
    await press("Escape", "Escape", 27);
    await press("o", "KeyO", 79, 2);
    assert.equal(await evaluate('document.querySelector("#vault-dialog").open'), true);
    assert.equal(await evaluate('document.querySelector("#desktop-picker").open'), false);
    const startupScreenshot = await command("Page.captureScreenshot", { format: "png" });
    await writeFile(join(evidence, "vault-chooser.png"), Buffer.from(startupScreenshot.data, "base64"));
    await fillInput("#vault-open-path", join(vault, "Missing folder"));
    await click("#confirm-open-vault");
    await waitExpression('document.querySelector("#vault-dialog-error")?.textContent.includes("does not exist")', "missing-vault error retained the chooser");
    assert.equal(await evaluate("app.vault.rootPath"), null);
    await fillInput("#new-vault-name", "Existing vault");
    await fillInput("#new-vault-location", createLocation);
    await click("#confirm-create-vault");
    await waitExpression('document.querySelector("#vault-dialog-error")?.textContent.includes("already exists")', "creation refused an existing vault");
    assert.equal(await readFile(join(createLocation, "Existing vault", "Keep.md"), "utf8"), "Keep the existing vault.\n");
    await fillInput("#new-vault-name", "Created vault");
    await click("#confirm-create-vault");
    const createdVault = join(createLocation, "Created vault");
    await waitExpression(`app.vault.rootPath===${JSON.stringify(createdVault)}&&!document.querySelector("#vault-dialog").open&&!app.changingVault`, "new vault opened");
    assert.equal(await evaluate("app.vault.getFiles().length"), 0);
    assert.equal(await evaluate("Object.keys(app.plugins.plugins).length"), 0);
    report.checks.push("A no-argument launch showed the vault chooser rather than the demo; Escape/shortcuts could not bypass it, and missing/existing-folder errors preserved the chooser and existing notes.");
    await createNote("First note.md");
    await focusEditor();
    const firstContent = "# First note\nSaved before changing vaults.\n";
    await command("Input.insertText", { text: firstContent });
    await waitExpression("app.dirty", "new-vault unsaved note");
    await click("#open-vault");
    await waitExpression('document.querySelector("#vault-dialog").open', "vault manager from ribbon");
    await click("#cancel-vault-selection");
    await waitExpression('!document.querySelector("#vault-dialog").open', "cancelled vault switch");
    assert.equal(await evaluate("app.dirty"), true);
    assert.equal(await evaluate("app.editor.getValue()"), firstContent);
    await click("#vault-switcher");
    await waitExpression('document.querySelector("#vault-dialog").open&&document.querySelector("#vault-dialog").dataset.busy==="false"', "vault manager from vault name");
    await press("Escape", "Escape", 27);
    await waitExpression('!document.querySelector("#vault-dialog").open', "Escape cancelled a switch with an existing vault");
    assert.equal(await evaluate("app.dirty"), true);
    assert.equal(await evaluate("app.editor.getValue()"), firstContent);
    await click("#vault-switcher");
    await waitExpression('document.querySelector("#vault-dialog").open', "vault manager reopened after Escape");
    await fillInput("#vault-open-path", vault);
    await click("#confirm-open-vault");
    await waitExpression(`app.vault.rootPath===${JSON.stringify(vault)}&&!document.querySelector("#vault-dialog").open&&!app.changingVault`, "existing vault opened through the chooser");
    assert.equal(await readFile(join(createdVault, "First note.md"), "utf8"), firstContent);
    assert.equal(await evaluate('app.workspace.leaves().some(leaf=>leaf.session?.document.file.path==="First note.md")'), false);
    report.createdVault = createdVault;
    report.checks.push("Create vault made a fresh folder; cancelling kept its dirty buffer, and opening an existing vault saved those notes before replacing the workspace without retaining foreign buffers.");
  } else {
    assert.equal(await evaluate('document.querySelector("#vault-dialog").open'), false);
  }
  const health = await evaluate('(async()=>await(await fetch("/api/health")).json())()');
  assert.match(health.runtime, /^\.NET 10\./);
  assert.equal(await evaluate("app.vault.adapter.getBasePath()"), vault);
  assert.deepEqual(await evaluate("Object.keys(app.plugins.plugins).sort()"), community ? ["sample-plugin"] : []);
  report.runtime = health.runtime;
  await waitExpression('Boolean(document.querySelector("#core-settings-stash")?.dataset.coreVerificationSource)', "core verification build identity");
  report.sourceFingerprint = await evaluate('document.querySelector("#core-settings-stash").dataset.coreVerificationSource');
  assert.equal(report.sourceFingerprint, filesMainConfiguration.sourceFingerprint, "Native artifact must be the frozen MAIN candidate");
  report.coreSettingsAvailability = await evaluate("app.core.states.map(({id,implemented,settingsSupport})=>({id,implemented,settingsSupport}))");
  if (freshInterfaceOnly) {
    report.checks.push("Real .NET host and interactive Blazor page opened the owned vault with no configuration directory seeded before launch.");
  } else {
    assert.equal(await readFile(join(vault, ".obsidian", "community-plugins.json"), "utf8"), communityConfiguration);
    report.checks.push("Real .NET host and interactive Blazor page opened an existing vault and imported its enabled-plugin list without rewriting it.");
  }

  if (discoveryPanesOnly) {
    const { checkDiscoveryPanes } = await import("../../../tools/discovery-pane-scenarios.mjs");
    await checkDiscoveryPanes({ directory: vault, evaluate, command, click, press, wait: waitExpression, report,
      restart: async prepare => { await restartDesktop(prepare); await waitForDesktopReady("Discovery pane restart"); },
      afterReload: () => waitForDesktopReady("Discovery local return"),
      capture: async mode => { const shot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "discovery-panes-" + mode + "-desktop.png"), Buffer.from(shot.data, "base64")); },
    });
  } else if (bookmarksOnly) {
    const { checkBookmarkWorkflows } = await import("../../../tools/bookmark-scenarios.mjs");
    await checkBookmarkWorkflows({ directory: vault, evaluate, command, click, press, wait: waitExpression, report,
      restart: async prepare => { await restartDesktop(prepare); await waitForDesktopReady("Bookmarks restart"); },
      afterReload: () => waitForDesktopReady("Bookmarks local return"),
      capture: async (mode = "graph-regression") => { const shot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "bookmarks-" + mode + "-desktop.png"), Buffer.from(shot.data, "base64")); },
    });
  } else if (originalFloatingOnly) {
    const { checkOriginalFloatingImport } = await import("../../../tools/original-floating-import-scenario.mjs");
    await checkOriginalFloatingImport({ directory: vault, evaluate, command, wait: waitExpression, mode: "desktop",
      restart: async () => { await restartDesktop(); await waitForDesktopReady("original floating workspace restart"); },
      report: detail => { report.originalFloatingImport = detail; } });
    report.checks.push("The captured original floating workspace imports into a real separate window with its active note and exact source bytes retained.");
  } else if (nativeRecentsOnly) {
    const { checkNativeRecentVaults } = await import("../../../tools/native-recent-vault-scenarios.mjs");
    const workspace = await mkdtemp(join(root, ".runtime", "native-recents-vaults-"));
    report.nativeRecentsWorkspace = workspace;
    await checkNativeRecentVaults({ directory: vault, workspace, evaluate, click, fillInput, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("native recent-vault restart") });
  } else if (githubIndexUiOnly) {
    const { checkGitHubIndexUi } = await import("../../../tools/github-index-ui-scenarios.mjs");
    await checkGitHubIndexUi({ evaluate, click, wait: waitExpression, report, label: "native-index-ui" });
    const shot = await command("Page.captureScreenshot", { format: "png" });
    await writeFile(join(evidence, "github-index-ui-complete-desktop.png"), Buffer.from(shot.data, "base64"));
  } else if (backlinkPanesOnly) {
    const { checkBacklinkPanes } = await import("../../../tools/backlink-pane-scenarios.mjs");
    await checkBacklinkPanes({ directory: vault, evaluate, command, click, press, wait: waitExpression, report,
      restart: async prepare => { await restartDesktop(prepare); await waitForDesktopReady("Backlink pane restart"); },
      afterReload: () => waitForDesktopReady("Backlink local return"),
      capture: async mode => { const shot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "backlink-panes-" + mode + "-desktop.png"), Buffer.from(shot.data, "base64")); },
    });
  } else if (outlinePanesOnly) {
    const { checkOutlinePanes } = await import("../../../tools/outline-pane-scenarios.mjs");
    await checkOutlinePanes({ directory: vault, evaluate, command, click, press, wait: waitExpression, report,
      restart: async prepare => { await restartDesktop(prepare); await waitForDesktopReady("Outline pane restart"); },
      afterReload: () => waitForDesktopReady("Outline local return"),
      capture: async mode => { const shot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "outline-panes-" + mode + "-desktop.png"), Buffer.from(shot.data, "base64")); },
    });
  } else if (searchPanesOnly) {
    const { checkSearchPanes } = await import("../../../tools/search-pane-scenarios.mjs");
    await checkSearchPanes({ directory: vault, evaluate, command, click, press, wait: waitExpression, report,
      restart: async prepare => { await restartDesktop(prepare); await waitForDesktopReady("Search pane restart"); },
      afterReload: () => waitForDesktopReady("Search local return"),
      capture: async mode => { const shot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "search-panes-" + mode + "-desktop.png"), Buffer.from(shot.data, "base64")); },
    });
  } else if (systemTrashOnly) {
    const { checkSystemTrash } = await import("../../../tools/system-trash-scenarios.mjs");
    await checkSystemTrash({ directory: vault, evaluate, command, click, press, wait: waitExpression, report,
      restart: async prepare => { await restartDesktop(prepare); await waitForDesktopReady("System trash restart"); },
      capture: async mode => { const shot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "system-trash-" + mode + "-desktop.png"), Buffer.from(shot.data, "base64")); },
    });
  } else if (folderOperationsOnly) {
    const { checkFolderOperations } = await import("../../../tools/folder-operations-scenarios.mjs");
    await checkFolderOperations({ directory: vault, evaluate, command, click, press, wait: waitExpression, report,
      restart: async prepare => { await restartDesktop(prepare); await waitForDesktopReady("Folder operations restart"); },
      capture: async mode => { const shot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "folder-operations-" + mode + "-desktop.png"), Buffer.from(shot.data, "base64")); },
    });
  } else if (fileExplorerOnly) {
    const { checkFileExplorer } = await import("../../../tools/file-explorer-scenarios.mjs");
    await checkFileExplorer({ directory: vault, evaluate, command, click, press, wait: waitExpression, report,
      restart: async prepare => { await restartDesktop(prepare); await waitForDesktopReady("Files pane restart"); },
      afterReload: () => waitForDesktopReady("Files local return"),
      capture: async mode => { const shot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "file-explorer-" + mode + "-desktop.png"), Buffer.from(shot.data, "base64")); },
    });
  } else if (workspaceStartupOnly) {
    const { checkWorkspaceStartup } = await import("../../../tools/workspace-startup-scenarios.mjs");
    await checkWorkspaceStartup({ directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report,
      restart: async prepare => { await restartDesktop(prepare); await waitForDesktopReady("original workspace startup"); },
      capture: async mode => { const shot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "workspace-startup-" + mode + "-desktop.png"), Buffer.from(shot.data, "base64")); },
    });
  } else if (paneResizeOnly) {
    const { checkPaneResize } = await import("../../../tools/pane-resize-scenarios.mjs");
    await checkPaneResize({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("pane resize restart"),
      capture: async mode => { const shot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "pane-resize-" + mode + "-desktop.png"), Buffer.from(shot.data, "base64")); },
    });
  } else if (diagnosticsOnly) {
    const { checkErrorLogging } = await import("../../../tools/error-log-scenarios.mjs");
    await checkErrorLogging({ evaluate, click, report, command, downloadDirectory: join(evidence, "diagnostics-desktop-download") });
  } else if (groupsPopoutsOnly) {
    const { connectWebViewerTarget } = await import("../../../tools/webviewer-scenarios.mjs");
    const tools = { directory: vault, evaluate, command, wait: waitExpression, report,
      targets: async () => (await fetch(endpoint + "/json/list")).json(), connect: connectWebViewerTarget, until: waitFor };
    if (nativeOsDragOnly) {
      const { checkWorkspaceOsTabDrag } = await import("../../../tools/workspace-os-tab-drag-scenario.mjs");
      await checkWorkspaceOsTabDrag({ ...tools, pid: child.pid });
    } else {
      const { checkWorkspaceGroupsPopouts } = await import("../../../tools/workspace-popout-scenarios.mjs");
      await checkWorkspaceGroupsPopouts({ ...tools, restart: restartDesktop, mode: "desktop",
        afterReload: () => waitForDesktopReady("workspace popout restart"),
        nativeUserClose: title => postNativeUserClose(child.pid, title),
      });
    }
  } else if (historyOnly) {
    const { checkWorkspaceHistory } = await import("../../../tools/workspace-history-scenarios.mjs");
    await checkWorkspaceHistory({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("workspace history restart"),
      capture: async name => { const shot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "history-" + name + "-desktop.png"), Buffer.from(shot.data, "base64")); },
    });
  } else if (dockingOnly) {
    const { checkWorkspaceDocking } = await import("../../../tools/workspace-docking-scenarios.mjs");
    await checkWorkspaceDocking({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("workspace docking restart"),
      capture: async name => { const shot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "docking-" + name + "-desktop.png"), Buffer.from(shot.data, "base64")); },
    });
  } else if (tabMovementOnly) {
    const { checkTabMovement } = await import("../../../tools/tab-movement-scenarios.mjs");
    await checkTabMovement({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("workspace tab movement restart"),
      capture: async name => { const shot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "tabs-" + name + "-desktop.png"), Buffer.from(shot.data, "base64")); },
    });
  } else if (coreStatusOnly) {
    const { checkCoreVerificationStatus } = await import("../../../tools/core-verification-scenarios.mjs");
    await checkCoreVerificationStatus({ evaluate, click, wait: waitExpression, restart: restartDesktop, report,
      capture: async () => { const shot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "core-status-desktop.png"), Buffer.from(shot.data, "base64")); },
    });
  } else if (communityInstallOnly) {
    const { checkCommunityInstallation } = await import("../../../tools/community-install-scenarios.mjs");
    await checkCommunityInstallation({ directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report,
      afterReload: () => waitForDesktopReady("community installation reload"),
      capture: async phase => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, `community-install-${phase ?? "complete"}-desktop.png`), Buffer.from(screenshot.data, "base64")); },
    });
    const { checkCommunityMarketplace } = await import("../../../tools/community-marketplace-scenarios.mjs");
    await checkCommunityMarketplace({ directory: vault, targetDirectory: join(vault, "Marketplace root target"), evaluate, command, click, press, wait: waitExpression, handleDialog, report,
      afterReload: () => waitForDesktopReady("community marketplace reload"),
      selectVault: async path => {
        if (await evaluate('document.querySelector("#settings-dialog").open')) { await closeSettings(); }
        await click("#vault-switcher");
        await waitExpression('document.querySelector("#vault-dialog").open', "marketplace vault chooser");
        await fillInput("#vault-open-path", path);
        await click("#confirm-open-vault");
        await waitExpression(`app.vault.rootPath===${JSON.stringify(path)}&&!app.changingVault&&!document.querySelector("#vault-dialog").open`, "marketplace vault selected");
      },
      capture: async phase => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, `community-marketplace-${phase}-desktop.png`), Buffer.from(screenshot.data, "base64")); },
    });
  } else if (communitySettingsOnly) {
    report.scope = "community-settings-runtime";
    const { checkCommunitySettings } = await import("../../../tools/community-settings-scenarios.mjs");
    await checkCommunitySettings({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report,
      afterReload: () => waitForDesktopReady("community settings reload"),
      selectVault: async path => {
        if (await evaluate('document.querySelector("#settings-dialog").open')) { await closeSettings(); }
        await click("#vault-switcher");
        await waitExpression('document.querySelector("#vault-dialog").open', "community vault chooser");
        await fillInput("#vault-open-path", path);
        await click("#confirm-open-vault");
        await waitExpression(`app.vault.rootPath===${JSON.stringify(path)}&&!app.changingVault&&!document.querySelector("#vault-dialog").open`, "community vault selected");
      },
      capture: async () => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, "community-settings-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (community) {
    await togglePlugin("sample-plugin", true);
    await waitExpression('document.querySelector(\'[data-plugin-id="sample-plugin"][data-loaded=true]\')', "unchanged sample plugin");
    assert.equal(await evaluate('document.querySelector("#plugin-status-bar [data-plugin-id=sample-plugin]").textContent'), "Status bar text");
    await runCommand("sample-plugin:open-modal-simple");
    await waitExpression('document.querySelector(".modal-content")?.textContent==="Woah!"', "sample modal");
    await click(".modal-close-button");
    await communitySettings();
    await click('[data-settings-plugin="sample-plugin"]');
    const settingSelector = "#plugin-settings-host input";
    await waitExpression(`document.querySelector(${JSON.stringify(settingSelector)})?.value==="default"`, "sample setting default");
    const setting = "Saved through Blazor and C#";
    await evaluate(`document.querySelector(${JSON.stringify(settingSelector)}).focus();document.querySelector(${JSON.stringify(settingSelector)}).select()`);
    await command("Input.insertText", { text: setting });
    const settingsPath = join(vault, ".obsidian", "plugins", "sample-plugin", "data.json");
    await waitFor(async () => {
      try {
        return JSON.parse(await readFile(settingsPath, "utf8")).mySetting === setting;
      } catch (error) {
        if (error.code !== "ENOENT") {
          throw error;
        }
        return false;
      }
    }, "settings persisted by .NET");
    await closeSettings();
    report.checks.push("Unmodified upstream sample plugin registered its ribbon/status bar, opened its modal, and persisted settings.");

    await togglePlugin("editor-probe", true);
    await waitExpression('document.querySelector(\'[data-plugin-id="editor-probe"][data-loaded=true]\')', "editor probe");
    const note = `Plugin smoke ${Date.now()}.md`;
    await createNote(note);
    await waitExpression(`app.current?.file.path===${JSON.stringify(note)}`, "note created through Blazor");
    const initialContent = "# Plugin compatibility\n\nTODO: Save through the .NET host. \u03bb \u4e2d\u6587\n";
    await focusEditor();
    await command("Input.insertText", { text: initialContent });
    await waitExpression("app.dirty", "visible editor input");
    await waitExpression('document.querySelector(".prototype-todo")?.textContent==="TODO"', "shared CodeMirror decoration");
    await click("#save-note");
    const notePath = join(vault, note);
    await waitFor(() => fileEquals(notePath, initialContent), "exact note bytes on disk");
    await waitExpression('document.querySelector("#plugin-status-bar [data-plugin-id=editor-probe]").textContent.includes("Modify events: 1")', "vault modify event");

    await runCommand("sample-plugin:replace-selected");
    let expectedContent = initialContent + "Sample editor command";
    await waitExpression(`app.editor.getValue()===${JSON.stringify(expectedContent)}`, "sample plugin editor command");
    await focusEditor();
    await command("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "s", code: "KeyS", windowsVirtualKeyCode: 83, modifiers: 2 });
    await command("Input.dispatchKeyEvent", { type: "keyUp", key: "s", code: "KeyS", windowsVirtualKeyCode: 83, modifiers: 2 });
    await waitFor(() => fileEquals(notePath, expectedContent), "Ctrl+S persisted plugin-edited bytes");
    await runCommand("sample-plugin:open-modal-complex");
    await waitExpression('document.querySelector(".modal-content")?.textContent==="Woah!"', "conditional command and MarkdownView identity");
    await click(".modal-close-button");
    await runCommand("editor-probe:read-through-node");
    await waitExpression(`Array.from(document.querySelectorAll(".notice")).some(item=>item.textContent===${JSON.stringify(`Node read succeeded: ${Buffer.byteLength(expectedContent, "utf8")} bytes`)})`, "actual renderer Node filesystem access");
    report.checks.push("Visible CodeMirror input and the unchanged plugin editor command saved exact disk bytes through C#; Ctrl+S worked.");
    report.checks.push("Shared CodeMirror extensions, vault modify events, conditional MarkdownView commands, and renderer Node filesystem access worked.");

    await click('[data-note-path="CRLF note.md"]');
    await waitExpression('app.current?.file.path==="CRLF note.md"', "existing CRLF/BOM note");
    assert.equal(await evaluate("app.editor.getValue()"), crlfContent);
    await focusEditor();
    await command("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "End", code: "End", windowsVirtualKeyCode: 35, modifiers: 2 });
    await command("Input.dispatchKeyEvent", { type: "keyUp", key: "End", code: "End", windowsVirtualKeyCode: 35, modifiers: 2 });
    await command("Input.insertText", { text: "CRLF edit" });
    await click("#save-note");
    const expectedCrlf = Buffer.from([0xef, 0xbb, 0xbf, ...Buffer.from(crlfContent + "CRLF edit")]);
    await waitFor(() => fileEquals(join(vault, "CRLF note.md"), expectedCrlf), "UTF-8 BOM and CRLF preserved through the visible editor");
    report.checks.push("The visible editor preserved existing UTF-8 BOM/CRLF bytes, and the main note round-tripped Unicode text.");

    const crlfLeft = await evaluate("app.workspace.activeLeaf.id");
    await runCommand("workspace:split-vertical");
    const crlfRight = await evaluate("app.workspace.activeLeaf.id");
    await click(`[data-tab-id="${crlfLeft}"]`);
    await waitExpression(`app.workspace.activeLeaf.id===${JSON.stringify(crlfLeft)}`, "left CRLF pane");
    await focusEditor();
    await press("End", "End", 35, 2);
    await click(`[data-tab-id="${crlfRight}"]`);
    await waitExpression(`app.workspace.activeLeaf.id===${JSON.stringify(crlfRight)}`, "right CRLF pane");
    await focusEditor();
    await press("a", "KeyA", 65, 2);
    await press("Enter", "Enter", 13);
    await waitExpression(`app.workspace.getLeafById(${JSON.stringify(crlfLeft)}).view.editor.getValue()==="\\r\\n"`, "a single newline replacement clamped the other pane's selection to one normalized character");
    await press("Home", "Home", 36, 2);
    const shortenedCrlf = "# Short\r\n";
    await command("Input.insertText", { text: "# Short" });
    await waitExpression(`app.workspace.getLeafById(${JSON.stringify(crlfLeft)}).view.editor.getValue()===${JSON.stringify(shortenedCrlf)}`, "shortened CRLF buffer synchronized without an invalid selection");
    await press("s", "KeyS", 83, 2);
    await waitFor(() => fileEquals(join(vault, "CRLF note.md"), Buffer.from([0xef, 0xbb, 0xbf, ...Buffer.from(shortenedCrlf)])), "shared CRLF save preserved the BOM");
    await press("w", "KeyW", 87, 2);
    await waitExpression('document.querySelectorAll(".workspace-tabs").length===1', "closed split returned to its original pane");
    report.checks.push("Shortening a shared CRLF document kept the other pane's selection in normalized document bounds and preserved the physical BOM/CRLF bytes.");

    const conflictNote = "Conflict recovery.md";
    await createNote(conflictNote);
    await waitExpression(`app.current?.file.path===${JSON.stringify(conflictNote)}`, "conflict-recovery note");
    const unsaved = "Unsaved local text.\n";
    await focusEditor();
    await command("Input.insertText", { text: unsaved });
    await waitExpression("app.dirty", "unsaved conflict text");
    const external = "Content from another editor.\n";
    await writeFile(join(vault, conflictNote), external);
    await expectErrors({ evaluate, report }, [{ source: "host", message: JSON.stringify({ error: "This file changed on disk. Your unsaved text is retained; reopen the file after resolving the conflict." }) }], async () => { await click("#save-note");
    await waitExpression('document.querySelector(".error-banner")?.textContent.includes("changed on disk")', "explicit save conflict"); }, "Check desktop explicit-save conflict protection");
    assert.equal(await evaluate("app.editor.getValue()"), unsaved);
    assert.equal(await readFile(join(vault, conflictNote), "utf8"), external);
    await click("#reload-note");
    await waitFor(async () => dialogs.length > 0, "discard confirmation");
    assert.match(dialogs.shift().message, /Discard unsaved text/);
    await command("Page.handleJavaScriptDialog", { accept: false });
    await waitExpression('!document.querySelector("#reload-note").disabled', "cancelled reload");
    assert.equal(await evaluate("app.editor.getValue()"), unsaved);
    assert.equal(await evaluate("app.dirty"), true);
    await click("#reload-note");
    await waitFor(async () => dialogs.length > 0, "second discard confirmation");
    await command("Page.handleJavaScriptDialog", { accept: true });
    dialogs.shift();
    await waitExpression(`app.editor.getValue()===${JSON.stringify(external)} && !app.dirty`, "conflict recovery");
    assert.equal(await readFile(join(vault, conflictNote), "utf8"), external);
    await click(`[data-note-path="${note}"]`);
    await waitExpression(`app.current?.file.path===${JSON.stringify(note)}`, "main note after recovery");
    report.checks.push("Conflicting saves retained local and external text; cancelling reload kept the edits, and confirmed reload recovered the disk version.");

    await evaluate('window.detachedProbeStatus=document.querySelector("#plugin-status-bar [data-plugin-id=editor-probe]")');
    await togglePlugin("editor-probe", false);
    await waitExpression('!document.querySelector(".prototype-todo") && !document.querySelector("#plugin-status-bar [data-plugin-id=editor-probe]")', "extension and status-bar cleanup");
    await evaluate("window.detachedProbeText=window.detachedProbeStatus.textContent");
    await evaluate('app.vault.trigger("modify",app.workspace.getActiveFile())');
    assert.equal(await evaluate("window.detachedProbeStatus.textContent===window.detachedProbeText"), true);
    await evaluate("delete window.detachedProbeStatus;delete window.detachedProbeText");
    assert.equal(await evaluate('app.commands.listCommands().some(command=>command.id.startsWith("editor-probe:"))'), false);
    report.checks.push("Disabling the editor probe removed its CodeMirror extension, command, status item, and event registration.");

    await communitySettings();
    await click('[data-toggle-plugin="failure-probe"]');
    await waitExpression('document.querySelector(\'[data-plugin-id="failure-probe"] .plugin-error\')?.textContent.includes("Expected fixture load failure")', "explicit plugin-load error");
    assert.equal(await evaluate('app.commands.listCommands().some(command=>command.id.startsWith("failure-probe:"))'), false);
    assert.equal(await evaluate('Boolean(document.querySelector("#plugin-status-bar [data-plugin-id=failure-probe]"))'), false);
    report.checks.push("A plugin that failed after partial registration was visibly rejected and its partial UI/commands were rolled back.");

    await rm(failureDirectory, { recursive: true });
    await command("Page.reload");
    await waitForDesktopReady("Blazor page after renderer reload");
    await click(`[data-note-path="${note}"]`);
    await waitExpression(`app.current?.file.path===${JSON.stringify(note)}`, "reopened note");
    assert.equal(await evaluate("app.editor.getValue()"), expectedContent);
    await togglePlugin("sample-plugin", true);
    await waitExpression('document.querySelector(\'[data-plugin-id="sample-plugin"][data-loaded=true]\')', "sample plugin after reload");
    await communitySettings();
    await click('[data-settings-plugin="sample-plugin"]');
    await waitExpression(`document.querySelector("#plugin-settings-host input")?.value===${JSON.stringify(setting)}`, "settings after reload");
    await click("#community-plugins-tab");
    await click('[data-toggle-plugin="sample-plugin"]');
    await waitExpression('!app.plugins.isManaging&&!document.querySelector(\'[data-plugin-id="sample-plugin"][data-loaded=true]\')', "sample plugin disabled and saved");
    await closeSettings();
    await evaluate('document.querySelectorAll(".notice").forEach(item=>item.remove());document.body.dispatchEvent(new MouseEvent("click",{bubbles:true}))');
    await delay(150);
    assert.equal(await evaluate('document.querySelectorAll(".notice").length'), 0);
    assert.equal(await evaluate('app.commands.listCommands().some(command=>command.id.startsWith("sample-plugin:"))'), false);
    report.checks.push("Reloading reopened the saved note and plugin settings; disabling the sample removed its commands and document event listener.");

    await togglePlugin("sample-plugin", true);
    await waitExpression('document.querySelector(\'[data-plugin-id="sample-plugin"][data-loaded=true]\')', "sample plugin for final screenshot");
    await togglePlugin("editor-probe", true);
    await waitExpression('document.querySelector(".prototype-todo")', "editor decoration after reload");
    const nested = "Folder/Workspace child.md";
    await createNote("Folder\\Workspace child.md");
    const nestedContent = "# Workspace child\n\nTODO: nested note.\n";
    await focusEditor();
    await command("Input.insertText", { text: nestedContent });
    await press("s", "KeyS", 83, 2);
    await waitFor(() => fileEquals(join(vault, "Folder", "Workspace child.md"), nestedContent), "nested note disk persistence");
    assert.equal(await evaluate('document.querySelector(\'[data-folder-path="Folder"]\').open'), true);
    await waitExpression(`document.querySelector('[data-note-path="${nested}"]').classList.contains("is-active")`, "active nested note highlighted in the file tree");
    const resize = await evaluate('(()=>{const bounds=document.querySelector("#left-sidebar-resizer").getBoundingClientRect();return {x:bounds.x+.5,y:bounds.y+150,width:app.workspace.leftSplit.width}})()');
    await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: resize.x, y: resize.y });
    await command("Input.dispatchMouseEvent", { type: "mousePressed", x: resize.x, y: resize.y, button: "left", clickCount: 1 });
    await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: resize.x + 36, y: resize.y, button: "left", buttons: 1 });
    await command("Input.dispatchMouseEvent", { type: "mouseReleased", x: resize.x + 36, y: resize.y, button: "left", clickCount: 1 });
    await waitExpression(`app.workspace.leftSplit.width===${resize.width + 36}`, "real sidebar drag resized the file explorer");
    await press("ArrowLeft", "ArrowLeft", 37, 1);
    await waitExpression(`app.current?.file.path===${JSON.stringify(note)}`, "Alt+Left navigation history");
    await press("ArrowRight", "ArrowRight", 39, 1);
    await waitExpression(`app.current?.file.path===${JSON.stringify(nested)}`, "Alt+Right navigation history");
    await press("o", "KeyO", 79, 2);
    await waitExpression('document.querySelector("#desktop-picker[data-picker=files]")?.open', "Ctrl+O quick switcher");
    await command("Input.insertText", { text: "plg smk" });
    await waitExpression(`document.querySelectorAll("[data-switcher-path]").length===1&&document.querySelector("[data-switcher-path]").dataset.switcherPath===${JSON.stringify(note)}`, "quick-switcher filtering");
    await press("Enter", "Enter", 13, 2);
    await waitExpression(`app.current?.file.path===${JSON.stringify(note)}&&document.querySelectorAll(".workspace-tab-header").length===2`, "Ctrl+Enter opened a new tab");
    report.checks.push("Hierarchical file navigation and active-file highlighting, nested note creation, real sidebar drag, Alt+Left/Right history, Ctrl+O fuzzy filtering and Ctrl+Enter new-tab opening worked through desktop controls.");

    await runCommand("editor-probe:open-in-tab");
    await waitExpression('document.querySelectorAll(".workspace-tab-header").length===3', "plugin-created WorkspaceLeaf tab");
    await waitExpression('Array.from(document.querySelectorAll(".notice")).some(item=>item.textContent==="WorkspaceLeaf opened the note in a new tab.")', "public WorkspaceLeaf identity");
    const leftLeaf = await evaluate("app.workspace.activeLeaf.id");
    await runCommand("workspace:split-vertical");
    await waitExpression('document.querySelectorAll(".workspace-tabs").length===2', "vertical split");
    assert.equal(await evaluate("app.workspace.getLayout().main.direction"), "vertical");
    await focusEditor();
    await press("End", "End", 35, 2);
    const splitEdit = "\nSplit buffer edit.\n";
    await command("Input.insertText", { text: splitEdit });
    expectedContent += splitEdit;
    await waitExpression(`app.workspace.getLeafById(${JSON.stringify(leftLeaf)}).view.editor.getValue()===${JSON.stringify(expectedContent)}`, "live shared buffers across panes");
    await press("s", "KeyS", 83, 2);
    await waitFor(() => fileEquals(notePath, expectedContent), "split edit saved without self-conflict");
    await runCommand("workspace:split-horizontal");
    await waitExpression('document.querySelectorAll(".workspace-tabs").length===3', "nested horizontal split");
    const directions = await evaluate("app.workspace.getLayout().main.children.map(child=>child.type==='split'?child.direction:child.type)");
    assert.ok(directions.includes("horizontal"));
    assert.equal(await evaluate('document.querySelectorAll(".workspace-leaf:not([hidden]) .prototype-todo").length'), 3);
    report.checks.push("A plugin created a real shared WorkspaceLeaf; right/down splits shared live document buffers, saved without self-conflicts and inherited registered CodeMirror extensions.");

    await click(`[data-tab-path="${nested}"]`);
    await waitExpression(`app.current?.file.path===${JSON.stringify(nested)}`, "select nested note tab");
    await focusEditor();
    await press("End", "End", 35, 2);
    const closingEdit = "Saved when closing its tab.\n";
    await command("Input.insertText", { text: closingEdit });
    await waitExpression("app.dirty", "dirty tab before close");
    await press("w", "KeyW", 87, 2);
    await waitExpression('!app.workspace.leaves().some(leaf=>leaf.session?.document.file.path==="Folder/Workspace child.md")', "dirty tab closed");
    await waitFor(() => fileEquals(join(vault, "Folder", "Workspace child.md"), nestedContent + closingEdit), "closing saved the tab");
    await runCommand("workspace:toggle-pin");
    const pinned = await evaluate("app.workspace.activeLeaf.id");
    await runCommand("workspace:toggle-right-sidebar");
    await waitExpression('!document.querySelector("#desktop-shell").classList.contains("right-collapsed")&&document.querySelector(".outline-heading")', "outline dock");
    await click(".outline-heading");
    assert.equal(await evaluate("app.editor.getCursor().line"), 0);
    const expectedLayout = await evaluate("(async()=>{await app.workspace.flushLayout();return app.workspace.getLayout()})()");
    const savedLayout = JSON.parse(await readFile(join(vault, ".obsidian", "vault-dotnet-workspace.json"), "utf8"));
    assert.equal(savedLayout.active, expectedLayout.active);
    assert.equal(savedLayout.main.children.length, expectedLayout.main.children.length);
    assert.equal(await readFile(join(vault, ".obsidian", "workspace.json"), "utf8"), originalWorkspace);
    await command("Page.reload");
    await waitForDesktopReady("saved tab/split layout after reload");
    await waitExpression('document.querySelectorAll(".workspace-tabs").length===3', "saved tab/split layout after reload");
    assert.deepEqual(await evaluate("app.workspace.getLayout()"), expectedLayout);
    assert.equal(await evaluate(`app.workspace.getLeafById(${JSON.stringify(pinned)}).pinned`), true);
    assert.equal(await evaluate("app.editor.getValue()"), expectedContent);
    assert.deepEqual(await evaluate("Object.keys(app.plugins.plugins).sort()"), ["editor-probe", "sample-plugin"]);
    report.checks.push("Closing a dirty tab saved its bytes; pin state, selected tabs, nested splits and sidebar visibility restored from the per-vault layout without changing Obsidian workspace.json.");
    report.restoredWorkspaceLayout = expectedLayout;

    await togglePlugin("sample-plugin", true);
    await togglePlugin("editor-probe", true);
    assert.equal(await evaluate('document.querySelectorAll(".workspace-leaf:not([hidden]) .prototype-todo").length'), 3);
    await runCommand("sample-plugin:open-modal-complex");
    await waitExpression('document.querySelector(".modal-content")?.textContent==="Woah!"', "unchanged sample plugin in restored multi-pane workspace");
    await click(".modal-close-button");
    await togglePlugin("editor-probe", false);
    assert.equal(await evaluate('document.querySelectorAll(".prototype-todo").length'), 0);
    await togglePlugin("editor-probe", true);
    await runCommand("workspace:toggle-right-sidebar");
    report.finalWorkspaceLayout = await evaluate("(async()=>{await app.workspace.flushLayout();return app.workspace.getLayout()})()");
    await evaluate('document.querySelectorAll(".notice").forEach(item=>item.remove())');
    assert.equal(await evaluate('document.querySelector("#client-errors").textContent'), "");
    assert.equal(await evaluate('Boolean(document.querySelector(".error-banner"))'), false);
    assert.deepEqual(JSON.parse(await readFile(join(vault, ".obsidian", "community-plugins.json"), "utf8")), ["sample-plugin", "editor-probe"]);
    assert.equal(await readFile(join(vault, ".obsidian", "workspace.json"), "utf8"), originalWorkspace);
    const screenshot = await command("Page.captureScreenshot", { format: "png" });
    await writeFile(join(evidence, "prototype.png"), Buffer.from(screenshot.data, "base64"));
    await writeFile(join(evidence, "workspace.png"), Buffer.from(screenshot.data, "base64"));
    await communitySettings();
    await click('[data-settings-plugin="sample-plugin"]');
    const settingsScreenshot = await command("Page.captureScreenshot", { format: "png" });
    await writeFile(join(evidence, "plugin-settings.png"), Buffer.from(settingsScreenshot.data, "base64"));
    await closeSettings();
    report.note = note;
    report.exactSavedContent = expectedContent;
    report.settings = { mySetting: setting };
    report.existingObsidianPluginConfigurationImportedWithoutRewrite = true;
    report.intentionalPluginTogglesPersisted = ["sample-plugin", "editor-probe"];
    report.existingObsidianWorkspaceUnchanged = true;
    report.samplePluginProvenance = JSON.parse(await readFile(join(root, "vendor", "sample-plugin.provenance.json"), "utf8"));
    for (const plugin of ["sample-plugin", "editor-probe"]) {
      assert.deepEqual(
        await readFile(join(vault, ".obsidian", "plugins", plugin, "main.js")),
        await readFile(join(root, ".runtime", "DemoVault", ".obsidian", "plugins", plugin, "main.js")),
        `The exercised ${plugin} bundle must match the current build`,
      );
    }
    const { checkViewHost } = await import("../../../tools/view-scenarios.mjs");
    await checkViewHost({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("custom-view desktop restart"),
      capture: async () => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, "custom-views-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (outgoingOnly) {
    await checkOutgoingWorkflows();
  } else if (workspaceTransitionOnly) {
    const { checkWorkspaceTransition } = await import("../../../tools/workspace-transition-scenarios.mjs");
    await checkWorkspaceTransition({
      directory: vault, evaluate, command, click, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("workspace-transition desktop restart"),
      selectVault: async path => {
        await click("#vault-switcher"); await waitExpression('document.querySelector("#vault-dialog").open', "vault path dialog ready");
        await click("#vault-open-path"); await fillInput("#vault-open-path", path);
        assert.equal(await evaluate('document.querySelector("#vault-open-path").value'), path);
        await click("#confirm-open-vault");
      },
      capture: async () => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "workspace-transition-desktop.png"), Buffer.from(screenshot.data, "base64")); },
    });
  } else if (workspacesOnly) {
    const { checkWorkspaceImport } = await import("../../../tools/workspace-import-scenarios.mjs");
    await checkWorkspaceImport({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Workspaces desktop restart"),
      capture: async () => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, "workspaces-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (mathEmbedsOnly) {
    await checkMathEmbedWorkflows();
  } else if (viewersOnly) {
    const { checkViewers } = await import("../../../tools/viewer-scenarios.mjs");
    await checkViewers({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("viewer desktop restart"),
      capture: async name => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "viewers-" + name + "-desktop.png"), Buffer.from(screenshot.data, "base64")); },
    });
  } else if (viewerProofsOnly) {
    const { checkViewerProofs } = await import("../../../tools/viewer-proof-scenarios.mjs");
    await checkViewerProofs({
      directory: vault, evaluate, command, wait: waitExpression, report,
      afterReload: () => waitForDesktopReady("viewer proof navigation"),
      capture: async name => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, name + "-desktop.png"), Buffer.from(screenshot.data, "base64")); },
    });
  } else if (mermaidOnly) {
    await checkMermaidWorkflows();
  } else if (audioOnly) {
    await checkAudioWorkflows();
  } else if (recoveryOnly) {
    const { checkRecovery } = await import("../../../tools/recovery-scenarios.mjs");
    await checkRecovery({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Recovery desktop restart"),
      capture: async () => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, "recovery-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (baseSummariesOnly) {
    await checkBaseSummaryWorkflows();
  } else if (basesOnly) {
    const { checkBases } = await import("../../../tools/bases-scenarios.mjs");
    if (!coreVerificationOnly) await checkBases({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Bases desktop restart"),
      capture: async () => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, "bases-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (additionalPluginsOnly) {
    const { checkAdditionalPlugins } = await import("../../../tools/additional-plugin-scenarios.mjs");
    try {
      await checkAdditionalPlugins({
        directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
        afterReload: () => waitForDesktopReady("additional Example-plugin desktop restart"), readConsoleErrors: () => [...consoleErrors], readRuntimeErrors: () => [...browserErrors], readExpectedShutdownErrors: () => [...expectedShutdownErrors],
        capture: async phase => {
          if (phase !== undefined && !["board", "restored", "linter", "refactor", "quickadd-template", "quickadd-capture", "omnisearch", "linter-preview", "linter-bulk", "refactor-headings", "quickadd-macro", "templater-226", "kanban-editing", "iconize", "iconize-emoji"].includes(phase)) { throw new Error("Unknown additional-plugin screenshot phase."); }
          const screenshot = await command("Page.captureScreenshot", { format: "png" });
          await writeFile(join(evidence, `additional-plugins-desktop${phase ? "-" + phase : ""}.png`), Buffer.from(screenshot.data, "base64"));
        },
      });
    } finally {
      report.artifacts = await readArtifacts();
      assert.deepEqual(report.artifacts, initialArtifacts, "Additional-plugin source or artifacts changed during the desktop scenario.");
      report.artifactStability = "verified-through-scenario";
    }
  } else if (reportedPluginsOnly) {
    const { checkReportedPlugins } = await import("../../../tools/reported-plugin-scenarios.mjs");
    try {
      await checkReportedPlugins({
        directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
        afterReload: () => waitForDesktopReady("reported community-plugin desktop restart"), readConsoleErrors: () => [...consoleErrors],
      });
    } finally {
      report.artifacts = await readArtifacts();
      assert.deepEqual(report.artifacts, initialArtifacts, "Reported-plugin artifacts changed during the desktop scenario.");
      report.artifactStability = "verified-through-scenario";
    }
  } else if (excalidrawOnly) {
    const { checkExcalidraw } = await import("../../../tools/excalidraw-scenarios.mjs");
    try {
      await checkExcalidraw({
        directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
        afterReload: () => waitForDesktopReady("actual Excalidraw desktop restart"),
      });
    } finally {
      report.artifacts = await readArtifacts();
      assert.deepEqual(report.artifacts, initialArtifacts, "Excalidraw artifacts changed during the desktop scenario.");
      report.artifactStability = "verified-through-scenario";
    }
  } else if (templaterOnly) {
    const { checkTemplater } = await import("../../../tools/templater-scenarios.mjs");
    await checkTemplater({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("actual Templater desktop restart"),
    });
  } else if (tagsOnly) {
    const { checkTagRendering } = await import("../../../tools/tag-scenarios.mjs");
    await checkTagRendering({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report,
      afterReload: () => waitForDesktopReady("tag renderer reload"),
      capture: async mode => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, `tags-${mode}-desktop.png`), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (renderersOnly) {
    await checkMarkdownProcessorWorkflows();
  } else if (suggestionsOnly) {
    await checkPluginSuggestionWorkflows();
  } else if (attachmentsOnly) {
    const { checkAttachments } = await import("../../../tools/attachment-scenarios.mjs");
    await checkAttachments({ directory: vault, evaluate, command, click, press, wait: waitExpression, report,
      restart: restartDesktop, afterReload: () => waitForDesktopReady("attachment desktop restart"),
      setClipboard: async (kind, value) => { await evaluate('(()=>{const {clipboard,nativeImage}=require("electron");'+(kind==="image"?'clipboard.writeImage(nativeImage.createFromPath('+JSON.stringify(value)+'))':'clipboard.writeText('+JSON.stringify(value)+')')+'})()'); },
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence,"attachments-"+mode+"-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (autosaveOnly) {
    const { checkMarkdownAutosave } = await import("../../../tools/autosave-scenarios.mjs");
    await checkMarkdownAutosave({
      directory: vault, targetDirectory: join(vault, "Autosave target"), evaluate, command, click, press, wait: waitExpression, handleDialog, report,
      restart: restartDesktop, afterReload: () => waitForDesktopReady("autosave desktop restart"),
      selectVault: async path => {
        await click("#vault-switcher"); await waitExpression('document.querySelector("#vault-dialog").open', "autosave vault chooser");
        await fillInput("#vault-open-path", path); await click("#confirm-open-vault");
        await waitExpression('app.vault.rootPath==='+JSON.stringify(path)+'&&!app.changingVault&&!document.querySelector("#vault-dialog").open', "autosave selected vault");
      },
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "autosave-" + mode + "-desktop.png"), Buffer.from(screenshot.data, "base64")); },
    });
  } else if (persistentDraftsOnly) {
    if (!persistentDraftsDiagnosticOnly) {
      const { checkPersistentDrafts } = await import("../../../tools/persistent-drafts-scenarios.mjs");
      await checkPersistentDrafts({
        kind: "desktop", directory: vault, evaluate, command, click, press, wait: waitExpression, report,
        lose: crashDesktop, reconnect: () => waitForDesktopReady("persistent drafts desktop restart"), origin: () => vaultEndpoint,
        capture: async mode => {
          const screenshot = await command("Page.captureScreenshot", { format: "png" });
          await writeFile(join(evidence, "persistent-drafts-" + mode + "-desktop.png"), Buffer.from(screenshot.data, "base64"));
        },
      });
    }
    const { checkNonMarkdownDrafts } = await import("../../../tools/persistent-drafts-scenarios-text.mjs");
    await checkNonMarkdownDrafts({
      kind: "desktop", directory: vault, evaluate, click, wait: waitExpression, report,
      lose: crashDesktop, reconnect: () => waitForDesktopReady("non-Markdown drafts desktop restart"),
      restart: async () => { await restartDesktop(); await waitForDesktopReady("non-Markdown drafts plugin discovery restart"); },
    });
  } else if (rescueReviewStateOnly) {
    const { checkRescueReviewState } = await import("../../../tools/draft-rescue-review-state-scenarios.mjs");
    await checkRescueReviewState({
      directory: vault, seed: rescueReviewStateSeed, evaluate, command, click, press, wait: waitExpression, report,
      restart: restartDesktop, afterReload: () => waitForDesktopReady("remembered rescue review restart"),
      capture: async mode => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, "rescue-review-state-" + mode + "-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (rescueInspectionOnly) {
    const { checkDraftRescueInspection } = await import("../../../tools/draft-rescue-inspection-scenarios.mjs");
    await checkDraftRescueInspection({
      directory: vault, seed: rescueInspectionSeed, evaluate, command, click, press, wait: waitExpression, report,
      restart: restartDesktop, afterReload: () => waitForDesktopReady("rescue inspection desktop restart"),
      capture: async mode => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, "rescue-inspection-" + mode + "-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (rescueReviewOnly) {
    const { checkDraftRescueReview } = await import("../../../tools/draft-rescue-review-scenarios.mjs");
    await checkDraftRescueReview({
      directory: vault, seed: rescueReviewSeed, evaluate, command, click, press, wait: waitExpression, report,
      restart: restartDesktop, afterReload: () => waitForDesktopReady("rescue review desktop restart"),
      readReveals: () => sessionLog.split(/\r?\n/).filter(line => line.startsWith("DRAFT_RESCUE_REVEAL ")).map(line => line.slice("DRAFT_RESCUE_REVEAL ".length)),
      selectVault: async path => {
        await click("#vault-switcher"); await waitExpression('document.querySelector("#vault-dialog").open', "review vault chooser");
        await fillInput("#vault-open-path", path); await click("#confirm-open-vault");
        await waitExpression(`app.vault.rootPath===${JSON.stringify(path)}&&!app.changingVault&&!document.querySelector("#vault-dialog").open`, "review selected vault");
      },
      capture: async mode => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, "rescue-review-" + mode + "-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (draftRescueOnly) {
    const { checkDraftRescue } = await import("../../../tools/draft-rescue-scenarios.mjs");
    await checkDraftRescue({
      directory: vault, profile: join(root, ".runtime", "smoke-profile-" + draftRescueProfile),
      evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop, stop: stopDesktop,
      interruptBackend, readRescueResults: () => sessionLog.split(/\r?\n/).filter(line => line.startsWith("DESKTOP_DRAFT_RESCUE ")).map(line => JSON.parse(line.slice("DESKTOP_DRAFT_RESCUE ".length))),
      afterReload: () => waitForDesktopReady("draft rescue desktop restart"),
      capture: async mode => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, "draft-rescue-" + mode + "-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (settingsWorkflowOnly) {
    const { checkSettingsWorkflow } = await import("../../../tools/settings-workflow-scenarios.mjs");
    const { connectSettingsTarget } = await import("../../../tools/settings-target.mjs");
    await checkSettingsWorkflow({
      directory: vault, evaluate, command, click, press, wait: waitExpression, until: waitFor, report,
      targets: async () => (await fetch(endpoint + "/json/list")).json(),
      connectSettingsTarget: () => connectSettingsTarget(endpoint, { background: !foregroundSmoke }),
      connectHelpTarget: () => connectSettingsTarget(endpoint, { background: !foregroundSmoke, targetTitle: "Slopsidian Help", width: 600, height: 680 }),
      connectSandboxTarget: session => connectSettingsTarget(session.debugEndpoint, { background: true, targetTitle: "Slopsidian", origin: session.endpoint, width: 1100, height: 800 }),
      profile: join(root, ".runtime", "smoke-profile-" + settingsWorkflowProfile),
      readPhysical: path => { const target = join(vault, path); assert.ok(!relative(vault, target).startsWith("..")); return readFile(target); },
      pass: message => { report.checks.push(message); console.log("PASS " + message); },
      capture: async (name, tools = {}) => {
        const screenshot = await (tools.command ?? command)("Page.captureScreenshot", { format: "png", fromSurface: true });
        await writeFile(join(evidence, "settings-workflow-" + name + "-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (modalFocusOnly) {
    const { checkModalFocus } = await import("../../../tools/modal-focus-scenarios.mjs");
    await checkModalFocus({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("modal keyboard desktop restart"),
      capture: async mode => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, "modal-focus-" + mode + "-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (modalLayoutOnly) {
    const { checkModalLayout } = await import("../../../tools/modal-layout-scenarios.mjs");
    await checkModalLayout({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("modal viewport desktop restart"),
      capture: async mode => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, "modal-layout-" + mode + "-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (configurationLifecycleOnly) {
    const { checkConfigurationLifecycle } = await import("../../../tools/configuration-lifecycle-scenarios.mjs");
    await checkConfigurationLifecycle({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("configuration lifecycle desktop restart"),
      capture: async phase => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, `configuration-lifecycle-desktop-${phase}.png`), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (hotkeysSecretsOnly) {
    report.scope = "hotkeys-secrets-runtime";
    const { checkHotkeysSecrets } = await import("../../../tools/hotkeys-secrets-scenarios.mjs");
    await checkHotkeysSecrets({
      host: "desktop", directory: vault, targetDirectory: join(vault, "Hotkeys foreign vault"), profile: join(root, ".runtime", "smoke-profile-" + hotkeysSecretsProfile),
      evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("hotkeys and secrets desktop restart"),
      selectVault: async path => {
        if (await evaluate('document.querySelector("#settings-dialog").open')) { await closeSettings(); }
        await click("#vault-switcher");
        await waitExpression('document.querySelector("#vault-dialog").open', "hotkeys vault chooser");
        await fillInput("#vault-open-path", path);
        await click("#confirm-open-vault");
        await waitExpression(`app.vault.rootPath===${JSON.stringify(path)}&&!app.changingVault&&!document.querySelector("#vault-dialog").open`, "hotkeys vault selected");
      },
      capture: async () => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, "hotkeys-secrets-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (navigationControlsOnly) {
    await command("Emulation.setDeviceMetricsOverride", { width: 1024, height: 800, deviceScaleFactor: 1, mobile: false });
    report.navigationViewport = { width: 1024, height: 800, deviceScaleFactor: 1, physicalDpiClaimed: false };
    await waitExpression('app.workspace.layoutReady&&!app.changingVault&&!app.core.busy', "fresh navigation owner after renderer viewport setup");
    const checkNavigation = freshInterfaceOnly
      ? (await import("../../../tools/interface-scenarios.mjs")).checkFreshInterfaceStartup
      : (await import("../../../tools/navigation-consistency-scenarios.mjs")).checkNavigationConsistency;
    await checkNavigation({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report,
      capture: async mode => {
        assert.match(mode, /^navigation-[a-z-]+$/);
        const screenshot = await command("Page.captureScreenshot", { format: "png", fromSurface: true });
        await writeFile(join(evidence, mode + "-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
    if(webHistoryPaneMenusOnly){
      const{checkWebHistoryPaneMenus}=await import("../../../tools/web-history-pane-menu-scenarios.mjs");
      await checkWebHistoryPaneMenus({directory:vault,report,evaluate,command,press,wait:waitExpression,endpoint,connectWindow:async name=>{const{connectSettingsTarget}=await import("../../../tools/settings-target.mjs");return connectSettingsTarget(endpoint,{background:!foregroundSmoke,targetWindowName:name})},capture:async(label,options={})=>{assert.match(label,/^web-history-pane-[a-z-]+$/);const screenshot=await(options.command??command)("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:false});const bytes=Buffer.from(screenshot.data,"base64"),path=join(evidence,label+"-desktop.png");await writeFile(path,bytes);(report.webHistoryPaneCaptures??=[]).push({label,path,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});}});
    } else if(webPaneMenusOnly){
      const {checkWebPaneMenus}=await import("../../../tools/web-pane-menu-scenarios.mjs");
      await checkWebPaneMenus({directory:vault,report,evaluate,command,press,wait:waitExpression,endpoint,connectWindow:async name=>{const{connectSettingsTarget}=await import("../../../tools/settings-target.mjs");return connectSettingsTarget(endpoint,{background:!foregroundSmoke,targetWindowName:name})},capture:async(label,options={})=>{assert.match(label,/^web-pane-[a-z-]+$/);const screenshot=await(options.command??command)("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:false});const bytes=Buffer.from(screenshot.data,"base64"),path=join(evidence,label+"-desktop.png");await writeFile(path,bytes);(report.webPaneCaptures??=[]).push({label,path,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});}});
    } else if(viewImageMenusOnly){
      const {checkViewImageMenus}=await import("../../../tools/view-image-menu-scenarios.mjs");
      await checkViewImageMenus({host:"desktop",report,evaluate,command,press,wait:waitExpression,connectWindow:async name=>{const{connectSettingsTarget}=await import("../../../tools/settings-target.mjs");return connectSettingsTarget(endpoint,{background:!foregroundSmoke,targetWindowName:name})},capture:async(label,options={})=>{assert.match(label,/^view-image-[a-z-]+$/);const screenshot=await(options.command??command)("Page.captureScreenshot",{format:"png",fromSurface:true});const bytes=Buffer.from(screenshot.data,"base64"),path=join(evidence,label+"-desktop.png");await writeFile(path,bytes);(report.viewImageCaptures??=[]).push({label,path,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});}});
    } else if(entryCopiesOnly){
      const {checkEntryCopies}=await import("../../../tools/entry-copy-scenarios.mjs");
      await checkEntryCopies({host:"desktop",report,evaluate,command,press,wait:waitExpression,connectWindow:async name=>{const{connectSettingsTarget}=await import("../../../tools/settings-target.mjs");return connectSettingsTarget(endpoint,{background:!foregroundSmoke,targetWindowName:name})},capture:async(label,options={})=>{assert.match(label,/^entry-copy-[a-z-]+$/);const screenshot=await(options.command??command)("Page.captureScreenshot",{format:"png",fromSurface:true});const bytes=Buffer.from(screenshot.data,"base64"),path=join(evidence,label+"-desktop.png");await writeFile(path,bytes);(report.entryCopyCaptures??=[]).push({label,path,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});}});
    } else if(tabCloseMenusOnly){
      const {checkTabClosing}=await import("../../../tools/tab-close-scenarios.mjs");
      await checkTabClosing({host:"desktop",report,evaluate,command,press,wait:waitExpression,connectWindow:async name=>{const{connectSettingsTarget}=await import("../../../tools/settings-target.mjs");return connectSettingsTarget(endpoint,{background:!foregroundSmoke,targetWindowName:name})},capture:async(label,options={})=>{assert.match(label,/^tab-close-[a-z-]+$/);const screenshot=await(options.command??command)("Page.captureScreenshot",{format:"png",fromSurface:true});const bytes=Buffer.from(screenshot.data,"base64"),path=join(evidence,label+"-desktop.png");await writeFile(path,bytes);(report.tabCloseCaptures??=[]).push({label,path,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});}});
    } else if(windowMenusOnly){
      const {checkWindowMenus}=await import("../../../tools/window-menu-scenarios.mjs");
      await checkWindowMenus({host:"desktop",report,evaluate,command,press,wait:waitExpression,connectWindow:async name=>{const{connectSettingsTarget}=await import("../../../tools/settings-target.mjs");return connectSettingsTarget(endpoint,{background:!foregroundSmoke,targetWindowName:name})},capture:async(label,options={})=>{assert.match(label,/^window-menu-[a-z-]+$/);const screenshot=await(options.command??command)("Page.captureScreenshot",{format:"png",fromSurface:true});const bytes=Buffer.from(screenshot.data,"base64"),path=join(evidence,label+"-desktop.png");await writeFile(path,bytes);(report.windowMenuCaptures??=[]).push({label,path,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});}});
    } else if(filesKeyboardOnly){const{checkFilesKeyboard}=await import("../../../tools/files-keyboard-scenarios.mjs");await checkFilesKeyboard({mixedTrashRecovery:mixedTrashRecoveryOnly,rootMenus:filesRootMenusOnly,host:"desktop",directory:vault,report,evaluate,command,press,wait:waitExpression,connectWindow:async name=>{const{connectSettingsTarget}=await import("../../../tools/settings-target.mjs");return connectSettingsTarget(endpoint,{background:!foregroundSmoke,targetWindowName:name})},capture:async(label,options={})=>{assert.match(label,/^files-keyboard-[a-z-]+$/);const screenshot=await(options.command??command)("Page.captureScreenshot",{format:"png",fromSurface:true}),bytes=Buffer.from(screenshot.data,"base64"),path=join(evidence,label+"-desktop.png");await writeFile(path,bytes);(report.filesKeyboardCaptures??=[]).push({label,path,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});}});
    } else if(mixedCopyToOnly){const{checkMixedCopyTo}=await import("./mixed-copyto-scenarios-c2.mjs");await checkMixedCopyTo({endpoint,host:"desktop",directory:vault,report,evaluate,command,press,wait:waitExpression,connectWindow:async name=>{const{connectSettingsTarget}=await import("../../../tools/settings-target.mjs");return connectSettingsTarget(endpoint,{background:!foregroundSmoke,targetWindowName:name})},capture:async(label,options={})=>{assert.match(label,/^mixed-copyto-[a-z-]+$/);const screenshot=await(options.command??command)("Page.captureScreenshot",{format:"png",fromSurface:true}),bytes=Buffer.from(screenshot.data,"base64"),path=join(evidence,label+"-desktop.png");await writeFile(path,bytes);(report.mixedCopyToCaptures??=[]).push({label,path,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});}});
    } else if(mixedRenameOnly){const{checkMixedRename}=await import("../../../tools/mixed-rename-scenarios.mjs");await checkMixedRename({host:"desktop",directory:vault,report,evaluate,command,press,wait:waitExpression,connectWindow:async name=>{const{connectSettingsTarget}=await import("../../../tools/settings-target.mjs");return connectSettingsTarget(endpoint,{background:!foregroundSmoke,targetWindowName:name})},capture:async(label,options={})=>{assert.match(label,/^mixed-rename-[a-z-]+$/);const screenshot=await(options.command??command)("Page.captureScreenshot",{format:"png",fromSurface:true}),bytes=Buffer.from(screenshot.data,"base64"),path=join(evidence,label+"-desktop.png");await writeFile(path,bytes);(report.mixedRenameCaptures??=[]).push({label,path,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});}});
    } else if(mixedRemovalOnly){const{checkMixedRemoval}=await import("../../../tools/mixed-removal-scenarios.mjs");await checkMixedRemoval({host:"desktop",directory:vault,report,evaluate,command,press,wait:waitExpression,connectWindow:async name=>{const{connectSettingsTarget}=await import("../../../tools/settings-target.mjs");return connectSettingsTarget(endpoint,{background:!foregroundSmoke,targetWindowName:name})},capture:async(label,options={})=>{assert.match(label,/^mixed-removal-[a-z-]+$/);const screenshot=await(options.command??command)("Page.captureScreenshot",{format:"png",fromSurface:true}),bytes=Buffer.from(screenshot.data,"base64"),path=join(evidence,label+"-desktop.png");await writeFile(path,bytes);(report.mixedRemovalCaptures??=[]).push({label,path,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});}});
    } else if(mixedTransfersOnly){const{checkMixedTransfers}=await import("../../../tools/mixed-transfers-scenarios.mjs");await checkMixedTransfers({host:"desktop",directory:vault,report,evaluate,command,press,wait:waitExpression,connectWindow:async name=>{const{connectSettingsTarget}=await import("../../../tools/settings-target.mjs");return connectSettingsTarget(endpoint,{background:!foregroundSmoke,targetWindowName:name})},capture:async(label,options={})=>{assert.match(label,/^mixed-transfers-[a-z-]+$/);const screenshot=await(options.command??command)("Page.captureScreenshot",{format:"png",fromSurface:true}),bytes=Buffer.from(screenshot.data,"base64"),path=join(evidence,label+"-desktop.png");await writeFile(path,bytes);(report.mixedTransfersCaptures??=[]).push({label,path,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});}});
    } else if(mixedFilesOnly){const{checkMixedFiles}=await import("../../../tools/mixed-files-scenarios.mjs");await checkMixedFiles({host:"desktop",directory:vault,report,evaluate,command,press,wait:waitExpression,connectWindow:async name=>{const{connectSettingsTarget}=await import("../../../tools/settings-target.mjs");return connectSettingsTarget(endpoint,{background:!foregroundSmoke,targetWindowName:name})},capture:async(label,options={})=>{assert.match(label,/^mixed-files-[a-z-]+$/);const screenshot=await(options.command??command)("Page.captureScreenshot",{format:"png",fromSurface:true}),bytes=Buffer.from(screenshot.data,"base64"),path=join(evidence,label+"-desktop.png");await writeFile(path,bytes);(report.mixedFilesCaptures??=[]).push({label,path,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});}});
    } else if(noticeLayoutOnly){const{checkNoticeLayout}=await import("../../../tools/notice-layout-scenarios.mjs");await checkNoticeLayout({host:"desktop",directory:vault,report,evaluate,command,press,wait:waitExpression,connectWindow:async name=>{const{connectSettingsTarget}=await import("../../../tools/settings-target.mjs");return connectSettingsTarget(endpoint,{background:!foregroundSmoke,targetWindowName:name})},capture:async(label,options={})=>{assert.match(label,/^notice-layout-[a-z-]+$/);const screenshot=await(options.command??command)("Page.captureScreenshot",{format:"png",fromSurface:true}),bytes=Buffer.from(screenshot.data,"base64"),path=join(evidence,label+"-desktop.png");await writeFile(path,bytes);(report.noticeLayoutCaptures??=[]).push({label,path,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});}});
    } else if(fileMoveOnly){const{checkFileMove}=await import("../../../tools/file-move-scenarios.mjs");await checkFileMove({host:"desktop",directory:vault,report,evaluate,command,press,wait:waitExpression,connectWindow:async name=>{const{connectSettingsTarget}=await import("../../../tools/settings-target.mjs");return connectSettingsTarget(endpoint,{background:!foregroundSmoke,targetWindowName:name})},capture:async(label,options={})=>{assert.match(label,/^file-move-[a-z-]+$/);const screenshot=await(options.command??command)("Page.captureScreenshot",{format:"png",fromSurface:true}),bytes=Buffer.from(screenshot.data,"base64"),path=join(evidence,label+"-desktop.png");await writeFile(path,bytes);(report.fileMoveCaptures??=[]).push({label,path,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});}});
    } else if(nativeFileActionsOnly){const{checkNativeFileActions}=await import("../../../tools/native-file-actions-scenarios.mjs");await checkNativeFileActions({host:"desktop",directory:vault,report,evaluate,command,press,wait:waitExpression,connectWindow:async name=>{const{connectSettingsTarget}=await import("../../../tools/settings-target.mjs");return connectSettingsTarget(endpoint,{background:!foregroundSmoke,targetWindowName:name})},capture:async(label,options={})=>{assert.match(label,/^native-file-[a-z-]+$/);const screenshot=await(options.command??command)("Page.captureScreenshot",{format:"png",fromSurface:true}),bytes=Buffer.from(screenshot.data,"base64"),path=join(evidence,label+"-desktop.png");await writeFile(path,bytes);(report.nativeFileCaptures??=[]).push({label,path,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});}});
    } else if(tabGroupMenuOnly){
      const{checkTabGroupMenu,checkTabGroupReload}=await import("../../../tools/tab-group-menu-scenarios.mjs");
      const tabGroupTools={host:"desktop",directory:vault,targetPath:"CRLF note.md",report,evaluate,command,press,wait:waitExpression,connectWindow:async name=>{const{connectSettingsTarget}=await import("../../../tools/settings-target.mjs");return connectSettingsTarget(endpoint,{background:!foregroundSmoke,targetWindowName:name})},capture:async(label,options={})=>{assert.match(label,/^tab-group-[a-z-]+$/);const screenshot=await(options.command??command)("Page.captureScreenshot",{format:"png",fromSurface:true}),bytes=Buffer.from(screenshot.data,"base64"),path=join(evidence,label+"-desktop.png");await writeFile(path,bytes);(report.tabGroupCaptures??=[]).push({label,path,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});}};
      await checkTabGroupMenu(tabGroupTools);
      if(process.env.SLOPSIDIAN_TAB_GROUP_BASELINE!=="1")await checkTabGroupReload({...tabGroupTools,reload:async()=>{await restartDesktop();await waitForDesktopReady("actual tab-group native restart");}});
    } else if(searchResultsMenuOnly){const{checkSearchResultsMenu}=await import("../../../tools/search-results-menu-scenarios.mjs");await checkSearchResultsMenu({host:"desktop",directory:vault,targetPath:"CRLF note.md",report,evaluate,command,press,wait:waitExpression,connectWindow:async name=>{const{connectSettingsTarget}=await import("../../../tools/settings-target.mjs");return connectSettingsTarget(endpoint,{background:!foregroundSmoke,targetWindowName:name})},capture:async(label,options={})=>{assert.match(label,/^search-results-[a-z-]+$/);const screenshot=await(options.command??command)("Page.captureScreenshot",{format:"png",fromSurface:true}),bytes=Buffer.from(screenshot.data,"base64"),path=join(evidence,label+"-desktop.png");await writeFile(path,bytes);(report.searchResultsCaptures??=[]).push({label,path,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});}});
    } else if (bookmarkFileActionsOnly) {
      const { checkBookmarkFileActions } = await import("../../../tools/bookmark-file-actions-scenarios.mjs");
      await checkBookmarkFileActions({ host: "desktop", directory: vault, targetPath: "CRLF note.md", evaluate, command, click, press, wait: waitExpression, report,
        capture: async label => {
          assert.match(label, /^bookmark-file-[a-z-]+$/);
          const screenshot = await command("Page.captureScreenshot", { format: "png", fromSurface: true });
          const bytes = Buffer.from(screenshot.data, "base64"), path = join(evidence, label + "-desktop.png");
          await writeFile(path, bytes);
          (report.bookmarkFileCaptures ??= []).push({ label, path, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
        },
      });
      if(bookmarkViewActionsOnly){const{checkBookmarkViewActions}=await import("../../../tools/bookmark-view-actions-scenarios.mjs");await checkBookmarkViewActions({host:"desktop",directory:vault,targetPath:"CRLF note.md",report,evaluate,command,press,wait:waitExpression,connectWindow:async name=>{const{connectSettingsTarget}=await import("../../../tools/settings-target.mjs");return connectSettingsTarget(endpoint,{background:!foregroundSmoke,targetWindowName:name})},capture:async(label,options={})=>{assert.match(label,/^bookmark-view-[a-z-]+$/);const screenshot=await(options.command??command)("Page.captureScreenshot",{format:"png",fromSurface:true}),bytes=Buffer.from(screenshot.data,"base64"),path=join(evidence,label+"-desktop.png");await writeFile(path,bytes);(report.bookmarkViewCaptures??=[]).push({label,path,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});}});}
    } else if (!freshInterfaceOnly) {
      const { checkHistoryMenus } = await import("../../../tools/history-menu-scenarios.mjs");
      await checkHistoryMenus({ host: "desktop", evaluate, command, click, press, wait: waitExpression, report,
        capture: async label => {
          assert.match(label, /^history-[a-z-]+$/);
          const screenshot = await command("Page.captureScreenshot", { format: "png", fromSurface: true });
          await writeFile(join(evidence, label + "-desktop.png"), Buffer.from(screenshot.data, "base64"));
        },
      });
      const { checkHistoryBranches } = await import("../../../tools/history-branch-scenarios.mjs");
      await checkHistoryBranches({ host: "desktop", evaluate, command, click, press, wait: waitExpression, report,
        connectHistoryWindow: async () => { const { connectSettingsTarget } = await import("../../../tools/settings-target.mjs"); return connectSettingsTarget(endpoint, { background: !foregroundSmoke, targetTitle: "Slopsidian" }); },
        capture: async (label, options = {}) => {
          assert.match(label, /^history-branch-[a-z-]+$/);
          const screenshot = await (options.command ?? command)("Page.captureScreenshot", { format: "png", fromSurface: true });
          const bytes = Buffer.from(screenshot.data, "base64"), path = join(evidence, label + "-desktop.png"); await writeFile(path, bytes);
          (report.historyBranchCaptures ??= []).push({ label, path, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
        },
      });
    }
  } else if (menusOnly) {    const { checkMenuApi } = await import("../../../tools/menu-scenarios.mjs");
    await checkMenuApi({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("menu API desktop restart"),
    });
  } else if (composerOnly) {
    const { checkNoteComposer } = await import("../../../tools/composer-scenarios.mjs");
    await checkNoteComposer({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Note composer desktop restart"),
      capture: async () => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, "composer-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (formatsOnly) {
    const { checkFormatConversion } = await import("../../../tools/format-scenarios.mjs");
    await checkFormatConversion({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("format conversion desktop restart"),
      capture: async () => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, "formats-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (previewsOnly) {
    const { checkPagePreviews } = await import("../../../tools/preview-scenarios.mjs");
    await checkPagePreviews({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Page preview desktop restart"),
      capture: async () => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, "previews-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (editingToolsOnly) {
    const { checkEditingTools } = await import("../../../tools/editing-tools-scenarios.mjs");
    await checkEditingTools({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("editor-tools desktop restart"),
      capture: async kind => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, `${kind}-desktop.png`), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (canvasesOnly) {
    const { checkCanvases } = await import("../../../tools/canvas-scenarios.mjs");
    await checkCanvases({
      directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Canvas desktop restart"),
      capture: async () => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, "canvases-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (graphsOnly) {
    const { checkGraphs } = await import("../../../tools/graph-scenarios.mjs");
    await checkGraphs({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Graph desktop restart"),
      capture: async () => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, "graphs-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
  } else if (presentationStructureLayoutOnly) {
    const { checkPresentationStructureLayout } = await import("../../../tools/presentation-structure-layout-scenarios.mjs");
    await checkPresentationStructureLayout({ host: "desktop", directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report, restart: restartDesktop,
        afterReload: () => waitForDesktopReady("Table presentation, nested restructuring and Canvas layouts restart"),
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", {format:"png"}); await writeFile(join(evidence,"presentation-structure-layout-"+mode+"-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (groupsCrossPropertiesArrangeOnly) {
    const { checkGroupsCrossPropertiesArrange } = await import("../../../tools/groups-cross-properties-arrange-scenarios.mjs");
    await checkGroupsCrossPropertiesArrange({ host: "desktop", directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report, restart: restartDesktop,
        afterReload: () => waitForDesktopReady("Group ordering, cross-property transfers and Canvas arrangement restart"),
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", {format:"png"}); await writeFile(join(evidence,"groups-cross-properties-arrange-"+mode+"-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (summariesTransfersBackgroundsOnly) {
    const { checkSummariesTransfersBackgrounds } = await import("../../../tools/summaries-transfers-backgrounds-scenarios.mjs");
    await checkSummariesTransfersBackgrounds({ host: "desktop", directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report, restart: restartDesktop,
        afterReload: () => waitForDesktopReady("Summary authoring, property transfers and group-background export restart"),
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", {format:"png"}); await writeFile(join(evidence,"summaries-transfers-backgrounds-"+mode+"-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (formulasFlowTablesOnly) {
    const { checkFormulasFlowTables } = await import("../../../tools/formulas-flow-tables-scenarios.mjs");
    await checkFormulasFlowTables({ host: "desktop", directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Bases filters, property positions and formatted Canvas export restart"),
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", {format:"png"}); await writeFile(join(evidence,"formulas-flow-tables-"+mode+"-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (filtersPositionFormattingOnly) {
    const { checkFiltersPositionFormatting } = await import("../../../tools/filters-position-formatting-scenarios.mjs");
    await checkFiltersPositionFormatting({ host: "desktop", directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Bases filters, property positions and formatted Canvas export restart"),
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", {format:"png"}); await writeFile(join(evidence,"filters-position-formatting-"+mode+"-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (configMultilineExportOnly) {
    const { checkConfigMultilineExport } = await import("../../../tools/config-multiline-export-scenarios.mjs");
    await checkConfigMultilineExport({ host: "desktop", directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Bases configuration, multiline Properties and local Canvas export restart"),
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", {format:"png"}); await writeFile(join(evidence,"config-multiline-export-"+mode+"-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (viewsScaleLinksOnly) {
    const { checkViewsScaleLinks } = await import("../../../tools/views-scale-links-scenarios.mjs");
    await checkViewsScaleLinks({ host: "desktop", directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Bases view management, Canvas virtualization and nested link restart"),
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", {format:"png"}); await writeFile(join(evidence,"views-scale-links-"+mode+"-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (navigationCreationOnly) {
    const { checkNavigationCreation } = await import("../../../tools/navigation-creation-scenarios.mjs");
    await checkNavigationCreation({ host: "desktop", directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Bases creation, nested reordering and Canvas navigation restart"),
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", {format:"png"}); await writeFile(join(evidence,"navigation-creation-"+mode+"-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (editableDataOnly) {
    const { checkEditableData } = await import("../../../tools/editable-data-scenarios.mjs");
    await checkEditableData({ host: "desktop", directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Editable Bases, nested Properties and Canvas restart"),
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", {format:"png"}); await writeFile(join(evidence,"editable-data-"+mode+"-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (visualAuthoringOnly) {
    const { checkVisualAuthoring } = await import("../../../tools/visual-authoring-scenarios.mjs");
    await checkVisualAuthoring({ host: "desktop", directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Canvas, Graph and destination authoring restart"),
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", {format:"png"}); await writeFile(join(evidence,"visual-authoring-"+mode+"-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (exportHandoffHistoryOnly) {
    const { checkExportHandoffHistory } = await import("../../../tools/export-handoff-history-scenarios.mjs");
    await checkExportHandoffHistory({ host: "desktop", directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Bases export, Properties handoff and recovery history restart"),
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", {format:"png"}); await writeFile(join(evidence,"export-handoff-history-"+mode+"-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (inlineStructureAudioOnly) {
    const { checkInlineStructureAudio } = await import("../../../tools/inline-structure-audio-scenarios.mjs");
    await checkInlineStructureAudio({ host: "desktop", directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Inline Bases, structured Properties and saved audio restart"),
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", {format:"png"}); await writeFile(join(evidence,"inline-structure-audio-"+mode+"-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (embedsTypedBulkOnly) {
    const { checkEmbedsTypedBulk } = await import("../../../tools/embeds-typed-bulk-scenarios.mjs");
    await checkEmbedsTypedBulk({ directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Bases embeds, typed Properties and visible bulk restart"),
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence,"embeds-typed-bulk-" + mode + "-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (cardsAudioBulkOnly) {
    const { checkCardsAudioBulk } = await import("../../../tools/cards-audio-bulk-scenarios.mjs");
    await checkCardsAudioBulk({ directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Cards, waveforms and reviewed bulk mention restart"),
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence,"cards-audio-bulk-" + mode + "-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (viewsInputsOnly) {
    const { checkViewsInputs } = await import("../../../tools/views-inputs-scenarios.mjs");
    await checkViewsInputs({ directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("List views, microphone inputs and visible mention authoring restart"),
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence,"views-inputs-" + mode + "-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (authoringControlsOnly) {
    const { checkAuthoringControls } = await import("../../../tools/authoring-controls-scenarios.mjs");
    await checkAuthoringControls({ directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Outgoing, Bases and audio controls restart"),
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence,"authoring-controls-" + mode + "-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (richEditingOnly) {
    const { checkRichEditing } = await import("../../../tools/rich-editing-scenarios.mjs");
    await checkRichEditing({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Rich Properties, footnotes and recovery restart"), evidenceDirectory: evidence, getNativePid: () => child.pid,
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence,"rich-editing-" + mode + "-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (structuredRecoveryOnly) {
    const { checkStructuredRecovery } = await import("../../../tools/structured-recovery-scenarios.mjs");
    await checkStructuredRecovery({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Multiline Properties and recovery restart"), evidenceDirectory: evidence, getNativePid: () => child.pid,
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence,"structured-recovery-" + mode + "-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (workflowControlsOnly) {
    const { checkWorkflowControls } = await import("../../../tools/workflow-controls-scenarios.mjs");
    await checkWorkflowControls({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Properties and Reading restart"), evidenceDirectory: evidence, getNativePid: () => child.pid,
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence,"workflow-controls-" + mode + "-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (propertiesReadingOnly) {
    const { checkPropertiesReading } = await import("../../../tools/properties-reading-scenarios.mjs");
    await checkPropertiesReading({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Properties and Reading restart"), evidenceDirectory: evidence, getNativePid: () => child.pid,
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence,"properties-reading-" + mode + "-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (authoringTransfersOnly) {
    const { checkAuthoringTransfers } = await import("../../../tools/authoring-transfers-scenarios.mjs");
    await checkAuthoringTransfers({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("markdown polish restart"), evidenceDirectory: evidence, getNativePid: () => child.pid,
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence,"authoring-transfers-" + mode + "-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (noteManagementOnly) {
    const { checkNoteManagement } = await import("../../../tools/note-management-scenarios.mjs");
    await checkNoteManagement({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("markdown polish restart"), evidenceDirectory: evidence, getNativePid: () => child.pid,
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence,"note-management-" + mode + "-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (authoringOrganizationOnly) {
    const { checkAuthoringOrganization } = await import("../../../tools/authoring-organization-scenarios.mjs");
    await checkAuthoringOrganization({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("markdown polish restart"), evidenceDirectory: evidence, getNativePid: () => child.pid,
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence,"authoring-organization-" + mode + "-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (linkAuthoringOnly) {
    const { checkLinkAuthoring } = await import("../../../tools/link-authoring-scenarios.mjs");
    await checkLinkAuthoring({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("markdown polish restart"), evidenceDirectory: evidence, getNativePid: () => child.pid,
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence,"link-authoring-" + mode + "-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (noteContinuityOnly) {
    const { checkNoteContinuity } = await import("../../../tools/note-continuity-scenarios.mjs");
    await checkNoteContinuity({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("markdown polish restart"), evidenceDirectory: evidence, getNativePid: () => child.pid,
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence,"note-continuity-" + mode + "-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (markdownPolishOnly) {
    const { checkMarkdownPolish } = await import("../../../tools/markdown-polish-scenarios.mjs");
    await checkMarkdownPolish({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("markdown polish restart"), evidenceDirectory: evidence, getNativePid: () => child.pid,
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence,"markdown-polish-" + mode + "-desktop.png"),Buffer.from(screenshot.data,"base64")); },
    });
  } else if (markdownInteractionOnly) {
    const { checkMarkdownInteraction } = await import("../../../tools/markdown-interaction-scenarios.mjs");
    await checkMarkdownInteraction({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("markdown interaction restart"), evidenceDirectory: evidence, getNativePid: () => child.pid,
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "markdown-interaction-" + mode + "-desktop.png"), Buffer.from(screenshot.data,"base64")); },
    });
  } else if (editorAssistanceOnly) {
    const { checkEditorAssistance } = await import("../../../tools/editor-assistance-scenarios.mjs");
    await checkEditorAssistance({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("editor assistance restart"), evidenceDirectory: evidence, getNativePid: () => child.pid,
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "editor-assistance-" + mode + "-desktop.png"), Buffer.from(screenshot.data,"base64")); },
    });
  } else if (noteNavigationOnly) {
    const { checkNoteNavigation } = await import("../../../tools/note-navigation-scenarios.mjs");
    await checkNoteNavigation({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("note navigation restart"), evidenceDirectory: evidence, getNativePid: () => child.pid,
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "note-navigation-" + mode + "-desktop.png"), Buffer.from(screenshot.data,"base64")); },
    });
  } else if (readingToolsOnly) {
    const { checkReadingTools } = await import("../../../tools/reading-tools-scenarios.mjs");
    await checkReadingTools({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("reading tools restart"), evidenceDirectory: evidence, getNativePid: () => child.pid,
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "reading-tools-" + mode + "-desktop.png"), Buffer.from(screenshot.data,"base64")); },
    });
  } else if (noteWorkflowsOnly) {
    const { checkNoteWorkflows } = await import("../../../tools/note-workflows-scenarios.mjs");
    await checkNoteWorkflows({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("note workflows restart"), evidenceDirectory: evidence, getNativePid: () => child.pid,
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "note-workflows-" + mode + "-desktop.png"), Buffer.from(screenshot.data, "base64")); },
    });
  } else if (editorWorkflowsOnly) {
    const { checkEditorWorkflows } = await import("../../../tools/editor-workflows-scenarios.mjs");
    await checkEditorWorkflows({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("editor workflows restart"), evidenceDirectory: evidence, getNativePid: () => child.pid,
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "editor-workflows-" + mode + "-desktop.png"), Buffer.from(screenshot.data, "base64")); },
    });
  } else if (readingDiscoveryOnly) {
    const { checkReadingDiscovery } = await import("../../../tools/reading-discovery-scenarios.mjs");
    await checkReadingDiscovery({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("reading discovery restart"),
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "reading-discovery-" + mode + "-desktop.png"), Buffer.from(screenshot.data, "base64")); },
    });
  } else if (editorProductivityOnly) {
    const { checkEditorProductivity } = await import("../../../tools/editor-productivity-scenarios.mjs");
    await checkEditorProductivity({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("editor productivity restart"),
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "editor-productivity-" + mode + "-desktop.png"), Buffer.from(screenshot.data, "base64")); },
    });
  } else if (noteAuthoringOnly) {
    const { checkNoteAuthoring } = await import("../../../tools/note-authoring-scenarios.mjs");
    await checkNoteAuthoring({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("note authoring restart"), evidenceDirectory: evidence, getNativePid: () => child.pid,
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "note-authoring-" + mode + "-desktop.png"), Buffer.from(screenshot.data, "base64")); },
    });
  } else if (editorImprovementsOnly) {
    const { checkEditorImprovements } = await import("../../../tools/editor-improvements-scenarios.mjs");
    await checkEditorImprovements({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("editor improvements restart"),
      capture: async mode => { const screenshot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "editor-improvements-" + mode + "-desktop.png"), Buffer.from(screenshot.data, "base64")); },
    });
  } else if (editorChromeOnly) {
    await checkEditorChromeWorkflows();
  } else if (discoveryOnly) {
    const { checkDiscovery } = await import("../../../tools/discovery-scenarios.mjs");
    await checkDiscovery({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("discovery renderer reload"),
    });
  } else if (filesOnly) {
    const { checkFileOperations } = await import("../../../tools/file-scenarios.mjs");
    await checkFileOperations({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("file operations desktop restart"),
    });
  } else if (appearanceOnly) {
    const checkAppearance = appearanceCatalogOnly ? (await import("../../../tools/appearance-theme-scenarios.mjs")).checkAppearanceCatalog : appearanceWatchOnly ? (await import("../../../tools/appearance-theme-scenarios.mjs")).checkAppearanceWatcher : appearanceThemesOnly ? (await import("../../../tools/appearance-theme-scenarios.mjs")).checkAppearanceThemes : appearanceResourcesOnly ? (await import("../../../tools/appearance-resource-scenarios.mjs")).checkAppearanceResources : (await import("../../../tools/appearance-scenarios.mjs")).checkAppearance;
    await checkAppearance({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report,
      restart: async prepare => { await restartDesktop(prepare); await waitForDesktopReady("Appearance restart"); },
      afterReload: () => waitForDesktopReady("Appearance local return"),
      readRequests: () => [...appearanceRequests],
      capture: async mode => { const shot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "appearance-" + mode + "-desktop.png"), Buffer.from(shot.data, "base64")); },
    });
  } else if (propertiesOnly) {
    const { checkProperties } = await import("../../../tools/organization-scenarios.mjs");
    await checkProperties({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("properties desktop restart"),
    });
    const { checkPropertiesPanes } = await import("../../../tools/properties-pane-scenarios.mjs");
    await checkPropertiesPanes({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report,
      restart: async prepare => { await restartDesktop(prepare); await waitForDesktopReady("Properties pane restart"); },
      afterReload: () => waitForDesktopReady("Properties local return"),
      capture: async mode => { const shot = await command("Page.captureScreenshot", { format: "png" }); await writeFile(join(evidence, "properties-" + mode + "-desktop.png"), Buffer.from(shot.data, "base64")); },
    });
  } else {
    await checkCoreWorkflows();
    const { checkCoreModules } = await import("../../../tools/core-scenarios.mjs");
    await checkCoreModules({
      evaluate, command, click, waitExpression, waitFor, press, runCommand, fillInput, createNote, focusEditor,
      fileEquals, closeSettings, restartDesktop, report, vault, targets: coreVerificationOnly ? coreVerificationTargets : undefined,
      desktopTargets: async () => (await fetch(endpoint + "/json/list")).json(),
    });
    await checkEditorChromeWorkflows();
    if (!coreVerificationOnly) { await checkPluginSuggestionWorkflows(); await checkMarkdownProcessorWorkflows(); }
    const { checkNoteComposer } = await import("../../../tools/composer-scenarios.mjs");
    await checkNoteComposer({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Note composer desktop restart"),
    });
    const { checkFormatConversion } = await import("../../../tools/format-scenarios.mjs");
    await checkFormatConversion({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("format conversion desktop restart"),
    });
    const { checkReadingView } = await import("../../../tools/reading-scenarios.mjs");
    if (!coreVerificationOnly) await checkReadingView({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report,
      afterReload: () => waitForDesktopReady("reading-mode renderer reload"),
    });
    const readingScreenshot = await command("Page.captureScreenshot", { format: "png" });
    await writeFile(join(evidence, "reading-desktop.png"), Buffer.from(readingScreenshot.data, "base64"));
    await checkOutgoingWorkflows();
    const { checkDiscovery } = await import("../../../tools/discovery-scenarios.mjs");
    await checkDiscovery({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("discovery renderer reload"),
    });
    const discoveryScreenshot = await command("Page.captureScreenshot", { format: "png" });
    await writeFile(join(evidence, "discovery-desktop.png"), Buffer.from(discoveryScreenshot.data, "base64"));
    const { checkOrganization, checkNamedWorkspaces, checkProperties } = await import("../../../tools/organization-scenarios.mjs");
    await restartDesktop();
    await checkOrganization({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("organization desktop restart"),
    });
    await checkNamedWorkspaces({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("named-workspace desktop restart"),
    });
    await restartDesktop();
    await checkProperties({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("properties desktop restart"),
    });
    const { checkFileOperations } = await import("../../../tools/file-scenarios.mjs");
    await checkFileOperations({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("file operations desktop restart"),
    });
    await restartDesktop();
    const { checkGraphs } = await import("../../../tools/graph-scenarios.mjs");
    await checkGraphs({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Graph desktop restart"),
      capture: async () => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, "graphs-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
    const { checkCanvases } = await import("../../../tools/canvas-scenarios.mjs");
    await checkCanvases({
      directory: vault, evaluate, command, click, press, wait: waitExpression, handleDialog, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Canvas desktop restart"),
      capture: async () => {
        const screenshot = await command("Page.captureScreenshot", { format: "png" });
        await writeFile(join(evidence, "canvases-desktop.png"), Buffer.from(screenshot.data, "base64"));
      },
    });
    const { checkPagePreviews } = await import("../../../tools/preview-scenarios.mjs");
    await checkPagePreviews({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("Page preview desktop restart"),
    });
    const { checkEditingTools } = await import("../../../tools/editing-tools-scenarios.mjs");
    await checkEditingTools({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("editor-tools desktop restart"),
    });
    const { checkRecovery } = await import("../../../tools/recovery-scenarios.mjs");
    await checkRecovery({
      directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
      afterReload: () => waitForDesktopReady("File recovery desktop restart"),
    });
    const { checkBases } = await import("../../../tools/bases-scenarios.mjs");
    if (!coreVerificationOnly) {
      await checkBases({ directory: vault, evaluate, command, click, press, wait: waitExpression, report, restart: restartDesktop,
        afterReload: () => waitForDesktopReady("Bases desktop restart"), });
      await checkBaseSummaryWorkflows();
      await restartDesktop();
      await checkMermaidWorkflows();
      await checkMathEmbedWorkflows();
    }
    await restartDesktop();
    await checkAudioWorkflows();
  }
  assert.deepEqual(browserErrors, [], "The desktop emitted an uncaught browser exception");
  report.browserErrors = browserErrors;
  report.consoleErrors = consoleErrors;
  report.artifacts = await readArtifacts();
  assert.deepEqual(report.artifacts, initialArtifacts, "Candidate artifacts changed during the desktop scenario; no mixed-build acceptance is valid.");
  report.artifactStability = "verified-through-scenario";
  if (community) {
    for (const path of [
      relative(root, join(vault, ".obsidian", "plugins", "sample-plugin", "main.js")),
      relative(root, join(vault, ".obsidian", "plugins", "editor-probe", "main.js")),
      relative(root, join(vault, ".obsidian", "plugins", "view-host-probe", "main.js")),
    ]) {
      report.artifacts.push({ path, sha256: createHash("sha256").update(await readFile(join(root, path))).digest("hex") });
    }
  }
  report.status = "passed";
} catch (error) {
  report.error = error.stack ?? String(error);
  report.pendingDialogs = [...dialogs];
  report.recentCommands = [...recentCommands];
  if (syntheticAudio && socket?.readyState === WebSocket.OPEN) {
    // Failure cleanup is limited to this disposable synthetic-audio session.
    if (dialogOpen) { await command("Page.handleJavaScriptDialog", { accept: false }); }
    report.audio = await evaluate('(()=>{const r=app.core.getEnabledPluginById("audio-recorder");const state={capture:r?.capture.state,tracks:r?.capture.liveTracks,saved:r?.saved,status:document.querySelector("[data-audio-status]")?.textContent};r?.capture.cancel();return state})()').catch(error => ({ diagnosticError: error.message }));
  }
  if (socket?.readyState === WebSocket.OPEN) {
    try {
      report.diagnostics = await evaluate(`({
        focused:{hasFocus:document.hasFocus(),tag:document.activeElement?.tagName,id:document.activeElement?.id},
        keys:globalThis.smokeKeys?.slice(-12),
        changingVault:globalThis.app?.changingVault,
        coreBusy:globalThis.app?.core.busy,
        coreStates:globalThis.app?.core.states.map(state=>({id:state.id,implemented:state.implemented,enabled:app.core.isEnabled(state.id)})),
        coreControls:Array.from(document.querySelectorAll("[data-core-toggle]")).map(button=>({id:button.dataset.coreToggle,disabled:button.disabled})),
        enabledPlugins:globalThis.app?Object.keys(app.plugins.plugins):[],
        cards:Array.from(document.querySelectorAll(".plugin-card")).map(card=>({id:card.dataset.pluginId,loaded:card.dataset.loaded,error:card.querySelector(".plugin-error")?.textContent})),
        clientError:document.querySelector("#client-errors")?.textContent,
        hostError:document.querySelector(".error-banner")?.textContent,
        dialogs:Array.from(document.querySelectorAll("dialog[open]")).map(dialog=>dialog.id),
        pluginModals:Array.from(document.querySelectorAll(".modal-container")).map(modal=>({classes:modal.className,text:modal.textContent.slice(0,1500),inputs:Array.from(modal.querySelectorAll("input")).map(input=>({placeholder:input.placeholder,value:input.value}))})),
        notices:Array.from(document.querySelectorAll(".notice")).map(notice=>notice.textContent),
        buffers:globalThis.app?app.workspace.leaves().map(leaf=>({id:leaf.id,type:leaf.view.getViewType(),path:leaf.session?.document.file.path,text:leaf.view.editor?.getValue().slice(0,300),sessionText:leaf.session?.text.slice(0,300),dirty:leaf.session?.dirty,selection:leaf.view.editor?.cm.state.selection.main.head,length:leaf.view.editor?.cm.state.doc.length})):[],
        workspace:globalThis.app?app.workspace.getLayout():null
      })`);
      report.browserErrors = browserErrors;
      const failure = await command("Page.captureScreenshot", { format: "png" });
      await writeFile(join(evidence, `${reportName}-failure.png`), Buffer.from(failure.data, "base64"));
    } catch (diagnosticError) {
      report.diagnosticError = diagnosticError.stack ?? String(diagnosticError);
      console.error("Could not capture the desktop failure:", diagnosticError);
    }
  }
  console.error(log.slice(-12000));
  throw error;
} finally {
  const stopped = await stopDesktop();
  if (originalUiBaseline) {
    // Compare actual prelaunch bytes only after the owned app has exited, so a
    // final autosave cannot escape the original-owner preservation check.
    const records = [];
    report.originalUiPreservation = { status: "running", checkedAfterOwnedProcessExit: Number.isInteger(stopped.exitCode), records };
    try {
      assert.ok(Number.isInteger(stopped.exitCode), "Original UI bytes require an observed owned process exit");
      for (const [path, encoded] of [[".obsidian/workspace.json", originalUiBaseline.workspace], [originalUiBaseline.originalFilePath, originalUiBaseline.source]]) {
        const before = Buffer.from(encoded, "base64"), after = await readFile(join(vault, path));
        const identity = bytes => ({ bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), base64: bytes.toString("base64") });
        records.push({ path, before: identity(before), after: identity(after), exact: after.equals(before) });
        assert.deepEqual(after, before, "Actual original prelaunch UI bytes changed: " + path);
      }
      report.originalUiPreservation.status = "passed";
    } catch (error) {
      report.originalUiPreservation.status = "failed";
      report.originalUiPreservation.error = String(error.stack ?? error);
      report.status = "failed";
      report.error ??= report.originalUiPreservation.error;
    }
  }
  report.browserErrors = [...browserErrors];
  report.consoleErrors = [...consoleErrors];
  if (browserErrors.length) {
    report.status = "failed";
    report.error ??= "The desktop emitted an uncaught renderer exception, including its final teardown; see browserErrors.";
  }
  if (additionalPluginsOnly && report.additionalPlugins) {
    const result = report.additionalPlugins;
    result.consoleErrors = [...consoleErrors];
    result.expectedShutdownErrors = [...expectedShutdownErrors];
    result.unexpectedConsoleErrors = consoleErrors.filter(error => !result.knownLimitations?.includes(error) && !expectedShutdownErrors.has(error));
    result.uncaughtRuntimeErrors = [...browserErrors];
    if (result.unexpectedConsoleErrors.length) {
      report.status = "failed";
      report.error ??= "Unexpected asynchronous plugin errors occurred, including final teardown; see additionalPlugins.unexpectedConsoleErrors.";
    }
  }
  const code = stopped.exitCode;
  const signal = stopped.exitSignal;
  report.exitCode = code;
  report.exitSignal = signal;
  report.windowExecution.states = [...log.matchAll(/^SMOKE_WINDOW_STATE (.+)$/gm)].map(match => JSON.parse(match[1]));
  report.nativeSmokeDeadline.hostRecords = [...log.matchAll(/^SMOKE_DEADLINE (.+)$/gm)].map(match => JSON.parse(match[1]));
  if (!foregroundSmoke && (!report.windowExecution.states.length || report.windowExecution.states.some(state => state.isVisible || state.isFocused || state.events.show || state.events.focus))) {
    report.status = "failed";
    report.error ??= "Background smoke must retain hidden, unfocused native windows throughout every generation.";
  }
  report.dotnetPid = stopped.dotnetPid;
  report.electronPid = stopped.electronPid;
  report.workerFixturePort = {"original":"tools/smoke.mjs","originalSha256":"02ef09a2882ea2e7f88f1cdb6c3a76aab07e6df6a68c1b1016ea84cd83cd45ee","changes":["Only import/root URLs adjusted for ignored runtime location.","Explicit desktop/main.cjs entry avoids sibling files-batches.json module resolution; no app semantics changed.","Own unique evidence output.","Mixed fixture explicitly enables Show all file types before launch."]};
  report.completedAt = new Date().toISOString();
  errorAudit.finish(report, log);
  if (code !== 0 || signal || log.includes("smoke deadline expired")) {
    report.status = "failed";
  }
  await writeFile(join(evidence, `${reportName}.log`), log);
  await writeFile(join(evidence, `${reportName}.json`), JSON.stringify(report, null, 2) + "\n");
  assert.equal(signal, null);
  assert.equal(code, 0, log);
  assert.equal(report.status, "passed", report.error ?? `See ${join(evidence, reportName + ".json")} for desktop diagnostics.`);
}
console.log(communityInstallOnly ? "The real desktop Community UI passed deterministic catalog/install/update/uninstall workflows; public downloads and full plugin parity remain separate evidence scopes." : additionalPluginsOnly ? "The ten exact supplied releases passed desktop startup/settings and selected workflows; the recorded Git backend limitation is not full plugin parity." : communitySettingsOnly ? "Community settings restored and persisted actual vault enablement across reload and vault changes; this is not remote-installation or full plugin parity." : reportedPluginsOnly ? "The six unchanged reported releases passed startup/settings/cleanup; this is not full plugin parity." : excalidrawOnly ? "Unchanged pinned Excalidraw scoped workflows passed; inspect the report for bounded execution coverage." : templaterOnly ? "Unchanged pinned Templater workflows passed; this bounded result is separate from core acceptance and full plugin compatibility." : community
  ? "Legacy community-plugin/workspace scenarios passed."
  : `${throughChooser ? "Vault chooser" : "Explicit-vault startup"} and ${report.coreChecks.length} core acceptance cases passed, including full desktop restarts. Independent host probes are not third-party community-plugin acceptance.`);
