# Keychain, Help and responsive shell, 2026-11-29

The default-theme UI/UX checkup now includes the missing Keychain page, real desktop Help and Sandbox actions, and a footer that retains its controls at narrow widths. This closes these specific gaps against the retained Obsidian 1.15.1 reference. Full UI/UX and roadmap acceptance remain open.

## Delivered behavior

- Keychain is a real searchable Settings page with the reference key icon, Secrets heading, Add, Edit and Delete controls, empty state and last-access descriptions. Listing and search read one metadata snapshot; they do not decrypt values. Only explicitly editing a selected entry peeks its value. The scope message accurately describes Slopsidian's existing profile-wide protected store.
- The actual auxiliary Settings document owns masked Add/Edit forms, explicit reveal/hide, Cancel and inline validation. Invalid IDs and empty form values stay in the editor. An atomic native save refuses duplicate creation or a rename collision without losing either entry. Existing 128-character legacy IDs can be updated or renamed; newly created IDs use the reference 64-character lowercase/digit/dash rules. Detached inputs are cleared on retirement, and stale or closing Settings callbacks cannot save or reveal.
- Narrow secret forms stack full-width labels and descriptions above their controls. Editing a rejected field clears its stale feedback without hiding another field's error or making a storage call.
- The public SecretStorage API adds validateId, passive peekSecret, boolean deleteSecret, changed events and durable throttled last-access metadata. Existing setSecret upsert and void removeSecret contracts remain available. A native SQLite transaction owns collision checks and renames. Protected storage stays under its existing local profile owner; browser hosts show an honest unavailable state and offer no plaintext fallback.
- Footer Help, F1 and the command palette open one reusable 600×680 native Help window. It includes the four reference resource rows, their actual icons and an accurate Slopsidian version header. The documentation, Discord and forum actions use fixed official destinations. Browser Help follows the reference documentation route. Help callbacks retire with their owning app/vault lifecycle; Escape closes the desktop surface.
- Sandbox vault launches a real second Electron/.NET application with its own temporary profile, vault and original sample notes. It copies no user notes, plugins or credentials. Repeated Open reuses that process, and a sandbox cannot recursively open another. Cooperative close honors ordinary close guards, waits for both processes and final log streams, then removes only verified owned paths. Failed or unverifiable cleanup retains diagnostics.
- Development and packaged startup share one explicit mutable runtime root. Packaging maps it to the existing external data directory, while keeping the executable/code root separate. Real filesystem regressions create, authenticate and clean Sandbox files outside a simulated ASAR install, preserving the isolated child profile. The shared .NET test-host launcher explicitly hides its helper console windows.
- A generated Sandbox uses the native version-one workspace file to open Welcome in Reading mode. It creates no original Obsidian workspace file and no longer displays an import notice for its own generated layout. A regression exercises the actual saved-first startup selection and preserves another vault's original workspace bytes.
- The footer wraps ordinary, plugin and autosave status items without overlap or horizontal overflow. A ResizeObserver publishes its actual height so notices and offline controls remain above it. Settings, Help and Manage vaults retain their original controls and callbacks. Long labels wrap while all original item owners remain attached.

## Validation

All five checks pass: TypeScript, UI bundle, native Debug, published WASM and static-web verification. Held source fingerprint: **9c93990da8c194e21a121060c485a1eda2e0562f0d0c2541ff883d560731773f** (1031 inputs). Complete npm tests pass **4312/4312 in 238 modules**; separate GitHub tests pass **49/49**. All 232 previous default modules remain, with six meaningful modules appended. A final focused run across the six new modules, Settings window driver and release packaging passes 154/154. Dependencies, lockfile and other package fields are preserved.

**12 hidden collections / 272 UI checks** use these same held builds:

| Collection | Checks |
| --- | ---: |
| Desktop fresh-interface | 3 |
| Desktop settings-workflow | 30 |
| Desktop menus | 12 |
| Desktop outline-panes | 15 |
| Desktop editor-chrome | 43 |
| Desktop modal-focus | 16 |
| Desktop reported-plugins | 12 |
| Desktop appearance-themes | 16 |
| Desktop navigation-controls | 54 |
| Published WASM settings | 20 |
| Published WASM navigation | 44 |
| Published WASM syntax-light | 7 |

The native Settings collection uses a fresh uniquely owned profile and real operating-system-protected synthetic secrets. Trusted renderer input exercises creation, masked editing, reveal/hide, cancel, collision refusal, atomic rename, legacy-ID preservation at 360px, last access, filtering and the actual close barrier. A narrowly scoped fixture moves an already protected synthetic ciphertext to a legacy ID without decrypting it. The runner verifies value equality through the public API and the absence of every synthetic plaintext from actual SQLite bytes; it never logs values or reads a user credential. Synthetic entries are removed at cleanup.

Footer acceptance measures real 1100/620/360px layouts, with and without owned long plugin samples, including hit targets, measured height, sibling intersections, workspace edge and overlay clearance. It restores the exact original footer/plugin nodes. All parent editor/document/caret/history/layout/recent identities and note/configuration bytes remain exact.

The 360px form check now measures full-width label boxes and one-line ID/Secret titles, as well as input hit targets. Narrow notices and offline controls clear the default sidebar action row; actual Manage vaults, Help and Settings hit targets are verified at every tested width. A first 18-image review caught these presentation failures and the Sandbox import notice even after its mechanical wave passed; that candidate remains superseded with its blocked visual review retained.

Help acceptance uses trusted footer/F1/actions in the genuine native document. External resource actions go through an explicit bounded recording fixture, restored by exact descriptor; no external browser is launched or claimed as tested. Sandbox acceptance starts the real separate application and verifies its distinct endpoint/profile/vault, matching held build, Reading-mode Welcome, empty plugins/secrets, process reuse, recursion refusal, clean cooperative exit, removed owned paths and final empty-log/window audit. Sandbox process identifiers are included in the foreground and final read-only process audits.

The native run also caught a real Help handshake defect hidden by an earlier plain-object event fixture. The permission handler now commits its grant and sends one synchronous reply. Electron 39.8.3 implements returnValue as an [immediate reply setter](https://raw.githubusercontent.com/electron/electron/v39.8.3/lib/browser/ipc-dispatch.ts), and its [reply channel consumes the first callback](https://raw.githubusercontent.com/electron/electron/v39.8.3/shell/common/gin_helper/reply_channel.cc). A one-shot event fixture now covers permitted, denied and foreign senders. Earlier icon/cleanup-binding and asynchronous-footer delivery mistakes in the new acceptance harness are also corrected and retained with their failed runs.

Closing-input handling is explicitly scoped. Ordinary socket failures, CDP errors, disconnects and timeouts still reject. If native Help destruction cuts off its final key reply, acceptance additionally requires a trusted unmodified Escape witnessed in the original Help document, unchanged live parent owners, the closed Help controller and removal of that exact target from the parent's target list. The transport outcome and verified destruction are recorded separately.

All smoke windows remain hidden, offscreen and nonfocusable with SLOPSIDIAN_SMOKE_FOREGROUND=0. **6725 foreground-owner samples show zero intrusions**, backed by window visibility/focus event audits. 18 current screenshots have hash-bound visual reviews. The read-only process audit covers 883 recorded occurrences / 211 unique identifiers; no owned process remains alive.

The published-WASM collections use cached, read-only GitHub content, with no renderer Node integration or native secret bridge. Cached source blobs remain exact, remote source is unchanged and raw/API downloads remain zero. Cleanup restores API/opener descriptors, temporary samples, configuration and original editor/workspace owners. Corrected sources and failed-run evidence are retained alongside final acceptance.

An earlier pre-freeze full run caught the packaging rewrite drift, now covered by the startup/runtime-root regressions. That run also recorded one internal CLR startup crash cascading through the shared vault-test hook. The same-environment isolated retry passed 22/22, followed by the complete held-candidate pass above. The failed log and process identifier remain retained; no runtime flag or Windows policy workaround was applied.

## Reference and limits

The retained Obsidian 1.15.1 app.js/app.css and exact cached 1.15.1 updater ASAR support the comparison. Help renderer and main-window branches were extracted without executing the archive; their app/main/CSS hashes match the retained reference. Focused REA summaries cover Keychain, secret editing and the exact current Help renderer. Selected classes parse completely; unresolved external semantics and the earlier full-application timeout remain explicit. The original Settings and Welcome frames are retained; no fresh original runtime screenshot or global pixel-perfect parity is claimed.

The reference uses a different secret-storage owner. This iteration deliberately retains Slopsidian's existing profile-wide OS-protected SQLite store and documents that scope instead of attempting a vault-local migration. Secret timestamps update on consumer reads, with the reference five-minute throttle, and become visible in the next Settings snapshot. The form rejects empty values while the public API retains its prior empty-value support.

The Help Discord URL follows the current [official community page](https://obsidian.md/community), rather than the older invite embedded in the updater. Documentation and forum actions use the reference destinations. Slopsidian keeps its own branding and version; sample notes are original.

Full menu/ribbon action inventories and management, remaining editor/Reading/Properties/callout/search/Settings/tab/sidebar/split/popout presentation, code language/copy controls and hidden-marker geometry, accessibility and physical DPI/native-frame acceptance, and broader roadmap/release work remain open. Native OS dialogs, picker, clipboard, drag, IME and autosave/Reload confirmations are excluded from this background wave. No signing, policy, registry or ACL change is made.

## Evidence

- [Immutable validation receipt](../../.runtime/evidence/shell-settings-validated-2026-11-29/receipt.json)
- [Collection assertions](../../.runtime/evidence/shell-settings-validated-2026-11-29/runs/candidate-9-collected.json)
- [Visual review](../../.runtime/evidence/shell-settings-validated-2026-11-29/runs/visual-review-candidate-9.json)
- [Starting-file and prior-evidence preservation](../../.runtime/evidence/shell-settings-validated-2026-11-29/runs/preservation-final.json)
- [Process audit](../../.runtime/evidence/shell-settings-validated-2026-11-29/runs/processes-final.json)
- [Keychain page](../../client/keychain-settings.ts), [Help](../../client/help.ts), [Sandbox lifecycle](../../desktop/sandbox.cjs), [footer measurement](../../client/status-bar-layout.ts)
