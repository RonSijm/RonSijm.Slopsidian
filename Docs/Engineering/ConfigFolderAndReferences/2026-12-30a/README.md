Config folders, Bases reference renaming and editor reliability — 30 December 2026

This delivery adds per-vault configuration folders, completes the four measured Advanced Files and links controls, connects Bases reference rewrites to the ordinary native/browser aggregate writer, and fixes mixed-line-ending editor startup. Beads retains the current roadmap and the wider Settings, menus, Bases views/APIs and platform work.

**Configuration folders and Advanced controls**

Open **Settings → Files and links → Advanced**. Enter a dot-prefixed folder in **Override config folder**, then choose **Relaunch**. Drafting a name performs no storage operation. An empty value selects `.obsidian`. Existing folders are adopted; a missing supported local folder is created without copying either configuration. The reload drains owned work and recreates the configuration, core/plugin, appearance and workspace consumers. A later fresh process retains the selection.

Selections live outside the vault, in the native profile or browser IndexedDB. Native Windows and genuine browser OPFS support new and existing folders. Cache-only GitHub vaults require an already bound cached inventory; an unavailable folder produces an explicit refusal. Source/owner changes, stale acknowledgements and storage failures are checked through the transition. An unconfirmed commit keeps editing locked until a confirmed restore, with a visible explanation.

| Advanced row | Verified behavior |
| --- | --- |
| Excluded files | Manage/Add/Delete/Save/Cancel; native prefix and bounded-regex interpretation; measured Search, Graph, Bases and suggestion/property consumers; complete metadata/resolver catalog and unsupported raw imports retained. |
| Override config folder | Explicit reload, per-vault persistence, selected-directory plugins/core/preferences/styles/workspaces, reset/new/existing folders, stale/failure/provider/restart ownership. |
| Allow URI callbacks | Default false; actual supported callback routing, encoded result/query fields and permission/owner guards. Runtime fixtures use recording delivery ports. |
| Rebuild vault cache | Dirty work is refused before rebuilding. Clean rebuilding reparses metadata and dependent views while retaining saved bytes, preferences, editor identity/selection/Undo and unrelated state. |

Earlier local implementation, before this iteration's config-folder row:

![Earlier synthetic local Slopsidian Advanced controls; config-folder override absent.](evidence/support/7fbfc575c2863f80-38f0250d629c-advanced-controls-light.png)

Current native overview and selected-directory browser states:

![Actual synthetic local native Advanced controls.](evidence/images/773ee8c0a693e0ca-6dc293d389e9-alternate-all-advanced-light.png)

![Actual synthetic local narrow browser configuration controls.](evidence/images/4dd1c31ccde539fd-9b8b5a191a30-alternate-config-narrow-dark.png)

![Actual synthetic cache-only selected configuration after choosing the alternate folder.](evidence/images/08cf4bb73f4b7b16-248516db6090-alternate-config-dark.png)

![Actual selected-directory Excluded files management.](evidence/images/64d5ce8505003152-6b9206632080-alternate-excluded-draft-cancel.png)

![Actual dirty-work refusal before rebuilding the cache.](evidence/images/09b81f4a8aec3aed-8d1d5136fdec-alternate-rebuild-refused-dirty.png)

Each current image's caption, source, digest and completed readability/clipping inspection are in [the evidence manifest](evidence/manifest.json). Ordinary bounded scrollers, incidental import notices and deliberate filename ellipses are identified in those inspections.

**Bases reference renaming**

In a clean saved base, open **Properties → formula editor → Property options → Rename formula and references…**. Enter the name, review the proposed changes and resulting YAML, then apply. The advanced formula-management modal exposes the same operation. Cancel/Escape discard the draft; changing the input invalidates the review.

Existing file/folder rename or move operations and a vault-wide note-property rename now prepare affected standalone `.base` sources and supported saved Markdown `base` fences. The prepared sources join the same expected-version aggregate as Markdown/frontmatter/Canvas references. Native and browser transports accept `.base` text in that aggregate, including moved-text receipts. Stale Base versions refuse the entire mixed batch before writes; rollback and protected/unsupported-path controls remain enforced.

Supported property consumers include direct/computed keys, `File.hasProperty(...)`, and property access through proved File-valued formula aliases, finite `if` branches and `Link.asFile()`. Parser-owned ranges retain BOMs, CRLFs, comments, opaque numeric spelling and unrelated YAML. Affected dirty sources refuse; independent dirty editor/session/document/selection/history/Undo owners remain intact. Query results refresh after acknowledged and externally observed changes.

![Actual formula rename and exact source review.](evidence/images/4b85be53ca8ab4f8-6a264380df41-formula-reference-source-review.png)

![Actual narrow formula review and principal actions.](evidence/images/feb0cd3902cd16fd-ddca2479da7a-formula-reference-source-review-narrow.png)

![Actual property/file/folder reference results.](evidence/images/5957748b8f24d9a3-e50da7bbcb61-file-property-folder-reference-results.png)

![Actual 5000-row query after formula rewriting, with pagination.](evidence/images/16a5eb4be78ea646-fe0592e347de-large-reference-rewrite-pagination.png)

Planning is bounded to 10,000 catalog files, 256 observed Bases/containing-note sources, 256 moved files/aggregate edits, 8 MiB aggregate source and 128 inline fences per note, plus existing expression budgets. Unproved owners, conflicting or mixed ignored/migrated targets, affected shared YAML aliases/tags and layouts without exact spans produce explicit refusals. Broader widget/embed/plugin/view and unbounded refactoring contracts remain in Beads.

The large-vault check also fixed generic link-planning cost. Five thousand zero-reference calls now perform zero catalog reads. The same 200 linked notes/1,201-file catalog falls from 720,800 to 3,603 reads with exact output. These are deterministic work counts. [Counted work proof](evidence/support/e9a8abd2f5a9399a-55214d255898-work-proof.json).

The supplied **Obsidian 1.12.7** formula-name callback rekeys its definition and active-view order while leaving dependent expression strings unchanged. Preserving dependent source here is an explicitly labelled Slopsidian extension. [Exact original callback replay](evidence/support/bca0e9617172fb53-a1889d04e673-native-rewrite-replay.json). Prior finite function/type/date/value/link corpora and the 80-entry native registration coverage retain their own [Value-family evidence](../../BasesValueFamilies/2026-12-30/README.md).

**Mixed line endings**

A valid note with LF frontmatter and a CRLF heading previously crashed during restoration because editor and parser line boundaries differed. Initial and synchronized editor states now use one consistent policy, retain exact raw spelling and preserve no-op selection/plugin state and edit/Undo. The actual failed fixture is retained for reproduction. CodeMirror displays the preserved carriage return as a visible `␍` control-character marker in Source and Live Preview; concealed/normalized rendering and universal standalone-CR behavior are outside this result.

![Actual mixed-line-ending note in Source; the preserved carriage return is visible.](evidence/images/5583a2e659cc8493-fc867502f797-mixed-source-light.png)

![Actual mixed-line-ending note in Live Preview; exact bytes remain unchanged.](evidence/images/e68a7183b1220acd-16ee0ff2abfa-mixed-live-preview-light.png)

**Verification and reproduction**

Final source: `cc8359ea6af12d070b7d9aa9d402ca1bd95fcec8fb5d82950c739b684716f426`, 1383 core inputs. [Whole source ZIP](evidence/source/54e3776b6e83bae3-bf25fe9e8170-candidate-8-source.zip) and [raw/normalized member inventory](evidence/source/f7b2b545e784f8e9-cbfef45c608f-candidate-8-source-archive.json). The native portable payload and standalone WASM catalogs bind this source; [independent package verification](evidence/package/4d8330b08bb1af70-46e3ca5fe71b-runtime-package-verification-4.json) checks every ZIP/stage member.

All eight recorded gates pass: TypeScript, UI build, Debug, native portable package, WASM publish, standalone web verification, 19248 complete default tests and 50 separate GitHub-provider tests. That is 19298 distinct tests; focused implementation suites overlap them. [Default log](evidence/gates/8bcf3bbb5eb68d38-9f8b94987e68-default-tests.log), [GitHub log](evidence/gates/c2f70a9e9b787cd7-84f147b93ac8-github-tests.log), [commands](evidence/gates/b6c2928fe7fb124f-d48b90d4a2e3-full-commands.json).

The 5 explicit final application reports contain 9 normally closed sessions and 10 closed windows, with zero show/focus events and zero final error records. 11 selected current captures are reviewed. Fixtures are local and synthetic; native Windows, genuine OPFS/WASM and cache-only hosts have separate scopes. [Native controls](evidence/applications/b356c6a80468076d-f6cfe51978a3-report.json), [browser controls](evidence/applications/7bd61f3c2e69aec5-7995e677d03e-report.json), [native Bases](evidence/applications/d7ac41404b68325a-88959e5dc7ef-report.json), [OPFS Bases](evidence/applications/51fd9c4eadfae579-2c411da8be77-report.json), [mixed rendering](evidence/applications/edbdf399c4ec7c27-102ab1861482-report.json).

Run the retained collectors from `Code` with the explicit final runtime configuration, a fresh output directory and the existing installed runtime. [Native collector](evidence/support/531089998659af07-7c3a8cd95965-executed-native-validation.mjs), [browser collector](evidence/support/6bbbd3039b86ff18-995e0410966a-executed-browser-validation.mjs), [Bases collector](evidence/support/8c5b03183c9a1345-e35e620fcea3-executed-collector.mjs), [mixed-note collector](evidence/support/c1bea3cb33662c0d-ff25f12b76b3-executed-mixed-render-apps.mjs), [runtime configuration](evidence/runtime/9fa38d308ed1f495-b7b93a7cbfa4-runtime-hosts-5.json), [exact mixed note](evidence/support/331a59788703fd74-edcfa97c0390-Default.md). Their original paths and exact argument forms remain in the copied reports/command records. Background collectors require `--root-authorized` or the retained explicit runtime-ready authorization, use wholly hidden/unfocused windows and keep the normal ten-second teardown bound. They use synthetic vault/profile directories; manual reproduction should use a disposable vault as well.

Failed, interrupted and successful superseded collections remain separately described in the manifest. The cancelled C7 full suite contributes no acceptance. Current final gates and reports alone support this delivery. [Prior receipt anchor](evidence/preservation/39f74627e54c112b-8cdbbb29f421-prior-receipts-anchor.json) preserves 30 earlier receipts; existing dirty work and Git HEAD/index are retained.

The original comparison uses supplied 1.12.7 components through declared ports. Latest/full-original bootstrap, unrestricted argument/error identity, other native platforms, physical OS input/clipboard/picker/URI delivery, arbitrary private plugins and deployment/release acceptance remain separate. FSA/OPFS receipts retain their exposed-content/metadata and locator limitations; they do not prove physical identity or crash-atomic transactions. The pinned WASM dependency advisory remains tracked as `Slopsidian-rwb`; dependency and SDK upgrades, signing and application-control policy changes are outside this iteration.
