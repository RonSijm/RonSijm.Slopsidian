# Deletion settings and attachment review

This is bounded delivery under `Slopsidian-v16.15.5` and its Gallery child `Slopsidian-v16.15.5.1`. The full Settings, visual-defaults, menus, adapters/filesystem, plugin and latest-original-app contracts remain open. The supplied comparison is **Obsidian 1.12.7**, not a claim about the latest installed release.

Files and links now exposes the three canonical controls together with their interactive consumers:

| Preference | Default | Choices |
| --- | --- | --- |
| Confirm before deleting files (`promptDelete`) | `true` | Toggle |
| Delete attachments when deleting files (`deleteUnlinkedAttachments`) | `ask` | Ask each time / Always / Never |
| Deleted files (`trashOption`) | `system` | Move to system trash / Move to Obsidian trash (.trash folder) / Permanently delete |

Defaults apply only when the key is absent; an existing local-trash choice remains local. Opening the page or searching inactive preferences reads existing state without saving or normalizing it. Imported opaque fields and raw values remain intact. A raw string `"false"` is truthy for confirmation; unsupported dropdown values stay visible as unsupported instead of silently choosing a destination. Supported explicit edits use the existing owned, serialized configuration queue. Inline failures, same-value retry, Reload, save-gated close and newer choices across older acknowledgements remain. Cache-only Settings can use a local preference overlay while the original cached documents and vault remain read-only.

## Interactive deletion

The generic **Delete** menu, Files Delete key and current-file commands use the configured policy. Primary confirmation names the exact file or folder, describes the captured destination, and adds the source-bound backlink or nonempty-folder warnings. The exact supplied permanent warning deliberately retains its original typo: **“The file will be permanent deleted.”** Checking **Don't ask again** changes `promptDelete` only after accepting the primary confirmation. Cancel leaves the source and preference unchanged. Turning confirmation off skips that first dialog even for the configured permanent mode; guarded storage review still runs.

Attachment candidates are captured from the selected file's resolved outgoing references before its removal. Markdown, Canvas and Bases extensions are excluded case-insensitively; other extensions and extensionless files can qualify. Actual resolved paths are deduplicated. After the primary acknowledgement, remaining inbound reference keys protect shared files, including a key with count zero. The current accepted metadata map is used rather than a stale replaced map. Folder deletion does not collect external attachments from its child notes.

`never` leaves optional attachments alone. `always` processes eligible remaining files serially. `ask` opens the checked tree/gallery picker **after the primary file has been removed**. Every candidate starts checked; folder selection is recursive and can be indeterminate. Tree and Gallery share one selection. **Cancel or Escape at this second prompt keeps the primary deletion and skips attachment deletion.** Clicking outside this attachment picker leaves it open. The attachment policy is captured before primary confirmation; the trash preference is read again for each actual removal. An unsupported attachment policy skips optional cleanup; an unsupported destination causes no removal.

Selected Files retain insertion order, skip the vault root or no-longer-existing entries, and prompt separately. Cancelling one item advances to the next. Explicitly named local/system/permanent rows and the aggregate reviewed mixed-removal UI keep their explicit method and independent permanent-acknowledgement contracts. They are current extensions, not evidence that the original uses one aggregate selected-file dialog. Direct plugin deletion/trash APIs retain their direct behavior rather than unexpectedly prompting or deleting orphan attachments.

System trash follows the measured explicit unsupported-capability fallback to local trash. Provider errors and read-only refusals propagate; they do not silently become permanent deletion or a fallback after a failed supported writer. Local trash is a recoverable storage destination, not editor Undo. One final native Windows case verifies and cleans only its owned synthetic Recycle Bin item. That measured result does not establish universal OS/provider trash behavior or general recovery parity.

## Gallery and ownership

Gallery loads on first activation. Actual registered embed creators take precedence and receive the real App, TFile, connected container, empty subpath and display mode under an owned Component. Built-in images/SVG, audio, video and PDF reuse the existing provider-aware binary API, media policy, SVG sanitizer and local PDF engine. Four load slots bound work. PDF readiness includes its first page; media readiness includes metadata. No workspace leaf is created, no external sample is fetched and media never autoplay. Unsupported, malformed or protected previews have honest inline fallback states and remain selectable.

Close, source removal and owner replacement retire publication, dispose late resources, stop/reset media, revoke only owned URLs and drain PDF/Component/read work through the actual request's idle/leave boundary. Optional preview fallback does not hide a deletion/storage error or an unexpected cleanup failure. Arbitrary plugin internals, codecs, cross-window creators and full original embed behavior remain outside this bounded proof.

Reviewed writers retain exact file/group identities, saved versions and byte preflight. Dirty selected sources refuse; unrelated drafts are not saved. New references and renamed/replaced offered attachments cannot transfer old deletion intent. Only this operation's real acknowledgement may hand ownership to its own newly emptied source view. Root/provider/configuration/document/window/leaf intent changes still retire work. Each acknowledged removal stays recorded if a later attachment fails; retry cannot replay earlier receipts. Lost acknowledgements remain unconfirmed rather than being inferred from absence. These stronger current guards are explicit integration choices beyond the isolated original's race timing. The original accepted Don't ask again setter is not awaited; the current owned queue also preserves pending-write/error/close ownership before proceeding, rather than claiming identical original race timing.

Reference protection is limited to the supported current metadata/indexed sources. It does not establish universal Canvas, registered-view or arbitrary plugin reference coverage. Original static methods, labels and CSS are source evidence, not original full-app rendering, focus, filesystem or latest-version acceptance.

## Evidence and captures

The immutable before source is `10bfe97f990e470f09f2556becc66a7164c6c11a24e99b7be33e403e084ebddc` (1,327 core inputs). The final C5 source is `a30d390eaed979d75d9599660e994cc8cee4634777cc9a158e7ae3461f3d852a` (1,335 inputs). Historical C4 evidence remains bound to `66ef07d2f247ce0b549b05b247ba7613cb279da0c686f79ad6fad5de83a91f92`; its labels and failed attempts are preserved, not relabelled as C5.

The final root verifier records **110 check groups and 48 wholly hidden windows** across the immutable before and final C5 cohorts. Final C5 has **22 control groups/six windows** and **37 deletion cases/74 groups/37 windows**. Every accepted session completes normal unforced shutdown with strict complete error audits. TypeScript, Debug, native package, standalone WASM publish/verification, **7,293 default tests plus 50 separate GitHub tests** pass; the 1,469 focused tests overlap rather than adding to the **7,343 distinct** total.

Historical C4 remains separate: 16 normally passed native cases from `deletion-apps-3` plus 21 passed remaining cases from `deletion-apps-4`, excluding and retaining the failed seventeenth harness-expectation case. Its additional corrected narrow collections and all earlier receipts remain historical evidence. A subsequent passing run never erases those failures.

All selected screenshots are unedited actual local **Slopsidian** runs with synthetic fixtures, not original Obsidian or deployed screenshots. Native/OPFS light and dark states, a cache-only read-only view, actual selection/confirmation/Gallery states and separate 700×740 Settings windows are included. Narrow desktop captures do not establish mobile-device behavior. Root-supplied image selection and direct review records bind each capture to its actual collection and source.

![Before: missing controls, native light](images/before-native.png)

[The same immutable before state in genuine OPFS](images/before-opfs.png).

![Canonical deletion controls, native light](images/native-light.png)

[Native dark](images/native-dark.png), [genuine OPFS light](images/opfs-light.png), [OPFS dark](images/opfs-dark.png), [cache-only narrow](images/readonly-narrow.png), [separate native Settings](images/native-window-narrow.png) and [separate OPFS Settings](images/opfs-window-narrow.png) show the principal presentation states.

![Owned attachment Gallery, native](images/native-gallery.png)

[OPFS Gallery](images/opfs-gallery.png), [shared tree/gallery subset and indeterminate folder](images/native-subset.png), [permanent warning](images/native-permanent.png), [nonempty folder](images/native-folder.png), [Cancel with Don't ask again](images/native-cancel-checkbox.png), [selected Cancel advances](images/native-selected-cancel.png) and [read-only menu](images/readonly-menu.png) show principal interactions. [Inline save refusal](images/native-save-failure.png), [inactive preference search](images/opfs-search.png) and [newest choice through held acknowledgements](images/native-pending-choice.png) retain the Settings lifecycle states.

## Full Files inventory and remaining work

The supplied Files display has 18 static setting-name calls, including conditional rows. The current page exposes 14 corresponding controls. The complete [18-row inventory](FILES-INVENTORY.md) distinguishes prior bounded work, this deletion delivery and remaining scope. **Excluded files, Override config folder, Allow URI callbacks and Rebuild vault cache remain unexposed.** Automatically update internal links is exposed, but complete original rename/link-updater behavior remains partial. Reload Files and links settings is an extra current action outside the original 18-row count.

The original default object, 35 exact consumer/data definitions, English strings, 73 isolated original consumer cases/15 extension classifications, selected CSS and actual local host reports are separate evidence layers. Their declared adapters and narrower acceptance limits remain. Full Settings/search/style/chrome inventory, wider menus including all original literal call sites, latest default-theme comparison, mobile/localization, arbitrary plugin/adapter/OS behavior, signing and deployment remain open.

## Reproduction

Use a fresh non-sensitive synthetic vault containing a clean note, an unshared binary/media attachment, a shared attachment referenced from a second note, and a nonempty folder with a child note linking to an external attachment. Disable Markdown autosave for the unrelated draft fixture. In Files and links, inspect all three Trash controls and search the inactive page by `deleteUnlinkedAttachments`; opening/searching should not write configuration.

Use generic Delete on the clean note. Check Don't ask again then Cancel and confirm that the note and preference are unchanged. Accept a fresh primary prompt with Ask each time enabled; verify that the note is already gone while tree/gallery selection is open. Toggle a file and an indeterminate folder, switch views, then Cancel or delete the subset. Shared files and the excluded document formats remain. Repeat with Never, Always, local/system/permanent choices and an existing dirty peer. The folder action must not remove its child's external attachment. A cache-only provider must keep writer menu actions disabled.

For Settings save-gating, use the retained collectors' explicitly labelled owned delay/refusal ports rather than changing a real provider or host policy. Attempt close while saves are held or refused, retain the newest choice through older acknowledgements, then retry or Reload. Use the existing hidden native/standalone WASM harnesses and fresh profiles for recapture. Require complete journals, exact saved-byte/provider results, owned resource drain and normal hidden shutdown; a passing retry does not erase an earlier failed run.

[Source/result accounting](source-result.json) binds the terminal command/results and raw report hashes; [direct image review](image-review.json) records every selected capture's source, dimensions, byte hash, readable states and presentation limits. The root's [immutable receipt](../../../../.runtime/evidence/settings-deletion-2026-12-30/receipt.json) and separate verification are the final acceptance boundary. All earlier receipts and failed attempts remain retained; the original full parent contracts stay open.
