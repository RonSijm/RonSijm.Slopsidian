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

![Earlier synthetic local Slopsidian Advanced controls; config-folder override absent.]({{artifact:before-advanced-overview}})

Current native overview and selected-directory browser states:

![Actual synthetic local native Advanced controls.]({{image:native-advanced-overview}})

![Actual synthetic local narrow browser configuration controls.]({{image:browser-config-narrow}})

![Actual synthetic cache-only selected configuration after choosing the alternate folder.]({{image:cached-selected-workspace}})

![Actual selected-directory Excluded files management.]({{image:excluded-manage}})

![Actual dirty-work refusal before rebuilding the cache.]({{image:rebuild-refused}})

Each current image's caption, source, digest and completed readability/clipping inspection are in [the evidence manifest](evidence/manifest.json). Ordinary bounded scrollers, incidental import notices and deliberate filename ellipses are identified in those inspections.

**Bases reference renaming**

In a clean saved base, open **Properties → formula editor → Property options → Rename formula and references…**. Enter the name, review the proposed changes and resulting YAML, then apply. The advanced formula-management modal exposes the same operation. Cancel/Escape discard the draft; changing the input invalidates the review.

Existing file/folder rename or move operations and a vault-wide note-property rename now prepare affected standalone `.base` sources and supported saved Markdown `base` fences. The prepared sources join the same expected-version aggregate as Markdown/frontmatter/Canvas references. Native and browser transports accept `.base` text in that aggregate, including moved-text receipts. Stale Base versions refuse the entire mixed batch before writes; rollback and protected/unsupported-path controls remain enforced.

Supported property consumers include direct/computed keys, `File.hasProperty(...)`, and property access through proved File-valued formula aliases, finite `if` branches and `Link.asFile()`. Parser-owned ranges retain BOMs, CRLFs, comments, opaque numeric spelling and unrelated YAML. Affected dirty sources refuse; independent dirty editor/session/document/selection/history/Undo owners remain intact. Query results refresh after acknowledged and externally observed changes.

![Actual formula rename and exact source review.]({{image:formula-rename-review}})

![Actual narrow formula review and principal actions.]({{image:formula-rename-narrow}})

![Actual property/file/folder reference results.]({{image:bases-properties}})

![Actual 5000-row query after formula rewriting, with pagination.]({{image:bases-large-query}})

Planning is bounded to 10,000 catalog files, 256 observed Bases/containing-note sources, 256 moved files/aggregate edits, 8 MiB aggregate source and 128 inline fences per note, plus existing expression budgets. Unproved owners, conflicting or mixed ignored/migrated targets, affected shared YAML aliases/tags and layouts without exact spans produce explicit refusals. Broader widget/embed/plugin/view and unbounded refactoring contracts remain in Beads.

The large-vault check also fixed generic link-planning cost. Five thousand zero-reference calls now perform zero catalog reads. The same 200 linked notes/1,201-file catalog falls from 720,800 to 3,603 reads with exact output. These are deterministic work counts. [Counted work proof]({{artifact:scaling-work-proof}}).

The supplied **Obsidian 1.12.7** formula-name callback rekeys its definition and active-view order while leaving dependent expression strings unchanged. Preserving dependent source here is an explicitly labelled Slopsidian extension. [Exact original callback replay]({{artifact:base-original-replay}}). Prior finite function/type/date/value/link corpora and the 80-entry native registration coverage retain their own [Value-family evidence](../../BasesValueFamilies/2026-12-30/README.md).

**Mixed line endings**

A valid note with LF frontmatter and a CRLF heading previously crashed during restoration because editor and parser line boundaries differed. Initial and synchronized editor states now use one consistent policy, retain exact raw spelling and preserve no-op selection/plugin state and edit/Undo. The actual failed fixture is retained for reproduction. CodeMirror displays the preserved carriage return as a visible `␍` control-character marker in Source and Live Preview; concealed/normalized rendering and universal standalone-CR behavior are outside this result.

![Actual mixed-line-ending note in Source; the preserved carriage return is visible.]({{image:mixed-source}})

![Actual mixed-line-ending note in Live Preview; exact bytes remain unchanged.]({{image:mixed-live-preview}})

**Verification and reproduction**

Final source: `{{sourceFingerprint}}`, {{sourceInputs}} core inputs. [Whole source ZIP]({{source.zip}}) and [raw/normalized member inventory]({{source.archiveReceipt}}). The native portable payload and standalone WASM catalogs bind this source; [independent package verification]({{package.verification}}) checks every ZIP/stage member.

All eight recorded gates pass: TypeScript, UI build, Debug, native portable package, WASM publish, standalone web verification, {{defaultTests}} complete default tests and {{githubTests}} separate GitHub-provider tests. That is {{distinctTests}} distinct tests; focused implementation suites overlap them. [Default log]({{gate.default-tests}}), [GitHub log]({{gate.github-tests}}), [commands]({{commands.full}}).

The {{acceptedApplications}} explicit final application reports contain {{normalSessions}} normally closed sessions and {{hiddenWindows}} closed windows, with zero show/focus events and zero final error records. {{reviewedImages}} selected current captures are reviewed. Fixtures are local and synthetic; native Windows, genuine OPFS/WASM and cache-only hosts have separate scopes. [Native controls]({{application.native-config}}), [browser controls]({{application.browser-config}}), [native Bases]({{application.bases-native}}), [OPFS Bases]({{application.bases-opfs}}), [mixed rendering]({{application.mixed-render}}).

Run the retained collectors from `Code` with the explicit final runtime configuration, a fresh output directory and the existing installed runtime. [Native collector]({{artifact:native-driver}}), [browser collector]({{artifact:browser-driver}}), [Bases collector]({{artifact:bases-driver}}), [mixed-note collector]({{artifact:mixed-driver}}), [runtime configuration]({{runtime}}), [exact mixed note]({{artifact:mixed-note}}). Their original paths and exact argument forms remain in the copied reports/command records. Background collectors require `--root-authorized` or the retained explicit runtime-ready authorization, use wholly hidden/unfocused windows and keep the normal ten-second teardown bound. They use synthetic vault/profile directories; manual reproduction should use a disposable vault as well.

Failed, interrupted and successful superseded collections remain separately described in the manifest. The cancelled C7 full suite contributes no acceptance. Current final gates and reports alone support this delivery. [Prior receipt anchor]({{preserved.receipts}}) preserves 30 earlier receipts; existing dirty work and Git HEAD/index are retained.

The original comparison uses supplied 1.12.7 components through declared ports. Latest/full-original bootstrap, unrestricted argument/error identity, other native platforms, physical OS input/clipboard/picker/URI delivery, arbitrary private plugins and deployment/release acceptance remain separate. FSA/OPFS receipts retain their exposed-content/metadata and locator limitations; they do not prove physical identity or crash-atomic transactions. The pinned WASM dependency advisory remains tracked as `Slopsidian-rwb`; dependency and SDK upgrades, signing and application-control policy changes are outside this iteration.
