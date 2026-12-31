# Bases creation settings and saved template properties

Local acceptance for `Slopsidian-dej.22.2`, 2026-12-29. Parent `Slopsidian-dej.22` remains in progress for broader inferred defaults and complete original-application comparison. The authoritative roadmap is the external Beads workspace at `D:\Source\RonSijm\Beads\Slopsidian`.

The New control now honors the saved native `.base` settings `newItemFolder` and `newItemTemplate`. Use the adjacent **New note defaults** caret to edit them, review the complete resulting base source, and apply one guarded save. The settings apply to all views of that base. Keyboard users can also use Arrow Down, the Context Menu key, or Shift+F10 on an enabled New button. The defaults caret remains available when the query prevents creation but view configuration is writable.

| Destination priority | Behavior |
| --- | --- |
| Explicit nonempty `newItemFolder` | Uses that existing folder. `/` explicitly selects the vault root. |
| Existing configured template in a non-root folder | Uses the template's parent folder. |
| Nonempty supported inferred folder | Uses the inferred folder. |
| Otherwise | Uses the normal new-note location preference. |

An empty inferred folder is a fallback sentinel, not an explicit root request. This corrects the earlier bounded assumption documented in [the previous iteration](../../BasesNoteDefaults/2026-12-29/README.md); that iteration's sealed evidence is retained unchanged. A template at the root has an empty parent and also falls through to inference or the normal preference.

A saved template supplies frontmatter properties only. Its body is excluded and placeholders such as `{{title}}` remain literal. Existing template properties replace filter suggestions rather than being merged with them. A present template with no properties supplies none. A missing template is reported before falling back to supported filter suggestions; a later appearance invalidates that reviewed fallback.

Rich maps, lists, nulls, comments, negative zero and numeric lexemes outside safe JavaScript precision remain as written. Ordinary supported values can be edited, renamed or removed; preserved rich values can be removed explicitly. The initial fixture has five editable properties and four preserved properties. Changing a shared YAML anchor is refused when it would change unreviewed dependents. Unsafe, ambiguous or oversized template/configuration sources produce an explanation instead of a partial rewrite. The base settings edit preserves BOM, CRLF, unrelated YAML, comments, opaque numeric values and named views.

Creation retains the existing exact destination/content review and create-only behavior. Template loading and creation bind the saved template's physical version/content, file model, vault/root/adapter, property-type assignments and editor lifecycle. A dirty template cannot be used; an unrelated dirty peer stays untouched. A changed template retires the offer even if its old bytes are later restored. Confirmation never overwrites an existing note or automatically retries. Once a file has been acknowledged, closing the dialog or retiring its template ownership keeps that file.

The limits remain explicit: up to 16 ordinary editable property rows, 16 KiB per edited value, 128 KiB body and 256 KiB complete frontmatter/new note. Rich preserved frontmatter is not silently truncated to 16 properties. YAML parsing is bounded to 32 aliases, depth 64 and 65,536 visited nodes. These witnesses are observable saved-version/content checks; they do not establish cross-process atomicity or physical inode identity.

## Runtime evidence

All screenshots show actual **local Slopsidian runs with synthetic fixtures**, not hosted deployment or original Obsidian UI. Native captures use the unsigned Windows Release package with the default dark theme. Browser captures use a fresh standalone WASM build, genuine OPFS and the default light theme inside the hidden browser harness. Both before captures use the default dark theme. Capture size is 1280×900. Long draft forms scroll normally; the reviewed settings, exact output, completion and refusal messages are readable and unclipped in the principal-state captures. The 20 retained images were inspected directly.

| Evidence | Result |
| --- | --- |
| Final core source | `e94c7b2b7192d4dc98e7c6be6edde238fd27ee417d070bf1bc8017d737593ce3`, 1,294 inputs; 12 changed inputs from the accepted before source |
| Main default suite | 6,438 passed; zero failures, cancellations, skips or todos |
| Separate GitHub-vault suite | 49 passed; total 6,487 tests across the two suites |
| Focused Bases suite | 92 passed, overlapping the default suite |
| Final actual app cohort | 13 checks per host, 26 total; 4 exact created files and 6 settings saves per host |
| Before actual app cohort | 1 check per host, 2 total; imported settings were ignored and filter defaults were shown |
| Background operation | Zero window show/focus events, no unexpected exceptions, console errors, dialogs or error-log records; normal unforced shutdown on both hosts |
| Original component comparison | 9 placement/property-precedence cases passed against the retained 1.12.7 component with synthetic adapters |
| Portable package | ZIP SHA-256 `ae5959c40eb3a538621204505fc55037d5cf6fcb3b509ea3685b43ed60489e6d`; every ZIP member checked against CRC and staged bytes |

The final UI collector uses trusted CDP pointer/keyboard input on real controls. Only the initial folder-picker result and documented setup/external-change barriers are controlled. It verifies exact seeded bytes, authorized `.base` edits, unchanged template and peer bytes, the unrelated dirty editor/session/document tuple, exact created UTF-8/CRLF content, and the complete visible app-model and physical native/OPFS inventories. It covers cancelling a settings review, rich property copying and edits/removals, template-parent/root/fallback placement, missing-template appearance, a real physical template change during destination preflight, dirty-template refusal with real Undo, and retirement after a file acknowledgement. Earlier focused tests retain collision/replay and root/adapter/query/type/model-change coverage; those cases are not all separate clicks in this UI cohort.

![Before: imported settings ignored, native dark](images/before-native-imported-settings-ignored.png)

Before: the same configured synthetic base offered `Rows/New note` and filter value `open`, rather than the configured folder and saved template properties. The [browser before view](images/before-browser-imported-settings-ignored.png) records the same gap.

![Configure defaults, native dark](images/native-settings-1-draft.png)

The actual per-base defaults editor selects `Outputs` and the saved `Templates/Project.md` template. [Browser light](images/browser-settings-1-draft.png).

![Review exact base settings, browser light](images/browser-settings-1-review.png)

The complete source preview preserves comments, large numeric lexemes and all named views while updating the two owned settings. [Native dark](images/native-settings-1-review.png).

![Review rich template properties and exact note, native dark](images/native-template-exact-review.png)

Exact note review retains rich YAML, negative zero, precision and literal placeholders, excludes the template body and includes only the explicitly entered body. [Browser light](images/browser-template-exact-review.png). Initial draft: [native dark](images/native-template-defaults.png), [browser light](images/browser-template-defaults.png).

![Confirmed file retained, browser light](images/browser-template-created.png)

Completion confirms the exact new file even when filters hide its row. [Native dark](images/native-template-created.png). Template-parent placement: [native dark](images/native-template-parent-placement.png), [browser light](images/browser-template-parent-placement.png).

![Missing template fallback, browser light](images/browser-missing-template-fallback.png)

A missing template reports the fallback and explains that a later appearance invalidates the offer. [Native dark](images/native-missing-template-fallback.png).

![Changed physical template refused, native dark](images/native-changed-template-refused.png)

The saved template changes after review during the controlled real preflight barrier; creation is refused and no stale output appears. [Browser light](images/browser-changed-template-refused.png).

![Unsaved template refused, browser light](images/browser-dirty-template-refused.png)

A dirty template has a terminal explanation, disabled review and no misleading loading message. Its draft survives until real Undo. [Native dark](images/native-dirty-template-refused.png).

## Reference provenance and limits

The authorized local original artifact is `.runtime/obsidian-1.12.7/app/resources/obsidian.asar`, package version 1.12.7, SHA-256 `2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712`. No original desktop application was launched. This is a retained reference version, not a claim about the latest available release.

Static inspection identified `newItemFolder`/`newItemTemplate`. The [component report](reference-component-report.json) records an unmodified original New-menu function (SHA-256 `fd18682be9be819e0a8ecc8f86b6bcb6e752294ce07e853281e28716376b45ac`) and original async/path helpers executed against synthetic in-memory Vault, FileManager, query/inference and inert UI adapters. The harness verifies the original ASAR and extracted member bytes before execution. Its offsets are UTF-16 code units in decoded `app.js`. All nine placement/property-precedence cases match. This does not execute the original filter parser/evaluator, full application, native storage or OS UI and does not prove complete semantic parity. Original application code is not copied into these durable docs.

REA analysis timed out with reusable partial evidence `ev_3d2d466fe787a072c4896a0fd433abc79e3525498d49e093cf2e6406fcb1873a`. Its partial syntax graph is not exhaustive semantic or runtime evidence. The component report and app captures carry the narrower claims used here.

Parent work remains open for broader native inference, dynamic/contextual expressions, further filter operators and type behavior, and complete original-app comparison. No performance campaign, distribution/signing, other-platform/device, crash-durability or browser-reliability closure is claimed. Existing intermittent browser shutdown/input issues remain tracked separately.

## Reproduction and immutable local receipt

The durable [executed UI collector](check-apps.mjs), [reference extractor](read-reference.mjs), [reference component checker](check-reference-component.mjs) and [machine-readable evidence](evidence.json) accompany this guide. The collectors preserve their original relative imports and are snapshots intended to run from a two-level `.runtime/<campaign>` directory. The private original artifact must already be provided locally; do not download another build as a substitute.

With this exact local checkout and retained campaign artifacts, use PowerShell from `Code`. Set `DOTNET_ROOT` to `.runtime/dotnet` and prepend it to PATH. Use the installed Node executable if it is not already on PATH. The final accepted commands were:

```powershell
node tools/test.mjs
node --test tests/github-vault.test.mjs
node --test tests/bases-controls.test.mjs tests/bases-creation-settings.test.mjs tests/bases-note-template.test.mjs tests/bases-note-creation.test.mjs tests/bases-note-defaults.test.mjs
node tools/verify-web.mjs --out=.runtime/bases-creation-rules-2026-12-29/candidate-4/published-web
node .runtime/bases-creation-rules-2026-12-29/check-reference-component.mjs
node .runtime/bases-creation-rules-2026-12-29/check-apps.mjs candidate-4 actual-apps-repro
```

Use a new collection name; the collector refuses an existing output directory. It requires the retained source catalog, `package.log` and matching packaged native/WASM outputs. A clean checkout requires fresh native packaging and WASM publication before running the collector; the retained package is local evidence, not a checked-in executable or deployment. The exact build commands and outputs are in the sealed candidate logs. Repeat runs do not replace the accepted evidence.

Four source ZIPs retain the before source and successive candidates. The final source archive SHA-256 is `4c8422401eaf4ff426a74aadedfd153876be73fab2412041ffeb6e412d863f54`. The new receipt at `.runtime/evidence/bases-creation-rules-2026-12-29/receipt.json` binds those archives, the package, fresh published assets, final test logs, actual before/after sessions, these docs and the collector. Source ZIP members are verified by CRC, raw byte hashes and normalized core-source hashes. Nine preceding receipts are rehashed and preserved.

Retained development history includes a first before-collector failure caused by incorrectly using the public document API for hidden `.obsidian` files (the API correctly refused it), a candidate-2 toolbar-inventory regression corrected by giving the auxiliary caret its own marker, and candidate-2 screenshots that prompted clearer loading/placeholder text, a live preserved-property count and repairable settings availability. Candidate 3 passed the full suite before those UX fixes. Only candidate 4's final app cohort is accepted for the current source; earlier failures and candidates are retained, not relabeled as passing final evidence.
