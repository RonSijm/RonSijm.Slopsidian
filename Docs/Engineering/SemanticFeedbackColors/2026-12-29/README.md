# Shared feedback and action colors

Delivered `Slopsidian-v16.16.1`, a bounded part of the default-theme comparison. Shared error, warning and success variables now use the selected native palette. Plugin refusals, Bases cell errors and trust warnings consume those variables. Primary and destructive buttons consume their public foreground, background and hover variables. A normal later error class rule can override the default.

Only `src/RonSijm.Slopsidian/wwwroot/app.css` changed among 1,307 verified source inputs. Existing neutral/code colors and unchosen default accent compatibility are retained. The broader `Slopsidian-v16.16` remains open.

## Reference and scope

The reference is the **supplied local Obsidian 1.12.7 default CSS**, extracted unchanged from the supplied ASAR. Its SHA-256 is `6245db88b65b1728ef136cc79b3ce3ef85ab860944abbe5198e9d6bd9abe9bea`; provenance and selected values are in [reference-colors.json](reference-colors.json). The original full application was not launched. These results establish selected CSS token and state behavior, not latest-upstream or full pixel equivalence.

| Mode | Error | Trust warning | Success |
| --- | --- | --- | --- |
| Dark | `#fb464c` | `#e9973f` | `#44cf6e` |
| Light | `#e93147` | `#ec7500` | `#08b94e` |

Destructive confirmation buttons use the error background and `--text-on-accent`. Menu rows remain unfilled, including our button-based menu DOM. Primary hover uses `--interactive-accent-hover` without a brightness filter. The semantic variables retain normal CSS cascade behavior; the former global `.plugin-error` important declaration is removed.

## Actual application states

The before and current runs use identical synthetic local vaults, viewport sizes and input sequences. Native and cached read-only fixtures begin dark; genuine OPFS begins light with a persisted bright accent (`#fff176`, resolved by existing appearance settings). Each fixture also switches modes live. Actual stale-dialog refusals, menu rows, main/popup actions, dirty editors and persisted data are product workflows. All screenshots come from hidden application rendering, with no foreground desktop interaction.

| Actual state | Before | Current |
| --- | --- | --- |
| Light main refusal and bright action | [Before](images/opfs-before-stale-edit-dialog-refused.png) | [Current](images/opfs-current-stale-edit-dialog-refused.png) |
| Light popup Edit | [Before](images/opfs-before-popup-edit-dialog.png) | [Current](images/opfs-current-popup-edit-dialog.png) |
| Dark main refusal | [Before](images/native-before-stale-edit-dialog-refused.png) | [Current](images/native-current-stale-edit-dialog-refused.png) |
| Dark enabled menu | [Before](images/native-before-file-context-menu.png) | [Current](images/native-current-file-context-menu.png) |
| Read-only disabled menu writers | [Before](images/readonly-before-file-context-menu.png) | [Current](images/readonly-current-file-context-menu.png) |
| Narrow light menu | [Before](images/native-before-narrow-light-menu.png) | [Current](images/native-current-narrow-light-menu.png) |

![Current actual light refusal with a readable bright primary action](images/opfs-current-stale-edit-dialog-refused.png)

The actual bright main-dialog button has black rather than white text. Its contrast calculated from the computed opaque foreground/background changes from **1.144:1 to 18.362:1**. The complete [action measurements](action-contrast.json) include native and OPFS main/popup buttons. These ratios are measurements, not a formal accessibility acceptance or a claim that every reference color meets a chosen threshold. Native error colors are preserved as supplied.

## Explicitly synthetic style coverage

The component plates apply actual application CSS to labelled synthetic error, trust-warning, cell-error, validation, primary/disabled/destructive and menu elements. They cover dark/light styles, deliberately injected semantic variable overrides, trusted hover and a later ordinary `.plugin-error` class rule with no important declaration. They do not establish real Bases/settings workflow, physical color-picker or theme asset-loader integration.

| Synthetic plate | Before | Current |
| --- | --- | --- |
| Dark defaults | [Before](images/native-before-semantic-components-dark.png) | [Current](images/native-current-semantic-components-dark.png) |
| Light defaults | [Before](images/native-before-semantic-components-light.png) | [Current](images/native-current-semantic-components-light.png) |
| Semantic variables | [Before](images/native-before-semantic-components-overridden.png) | [Current](images/native-current-semantic-components-overridden.png) |
| Primary hover | [Before](images/native-before-semantic-components-hover-cta.png) | [Current](images/native-current-semantic-components-hover-cta.png) |
| Destructive hover | [Before](images/native-before-semantic-components-hover-warning.png) | [Current](images/native-current-semantic-components-hover-warning.png) |
| Ordinary later class rule | [Before](images/native-before-semantic-components-class-override.png) | [Current](images/native-current-semantic-components-class-override.png) |

The synthetic foreground-variable override intentionally uses an important variable declaration to outrank the already delivered inline accent foreground. Other chosen variables use ordinary cascade rules. The separate later class rule uses no important declaration. All selected image labels and controls are readable; the wide synthetic plate has a horizontal scrollbar. Every one of the [24 original captures](screenshots.md) was opened directly for review.

## Validation and integrity

- 6,633 default tests and 49 separate GitHub plugin tests passed: **6,682 total**, no failures, cancellations, skips or todo. The 96 focused appearance/menu tests also passed and overlap that total. Direct TypeScript checking passed.
- Unsigned native Release portable packaging and standalone WASM publication/verification passed at the exact accepted source. Native ZIP `bb573feea607f244e957ee104b8019aebb72b7e9b78315323ab6f43c4fcc91ae` has 1,134 members, verified against staging and ZIP CRCs. WASM offline shell is `7a73c5a31b1596511a5e63a671849585`.
- **83 workflow checks before and 83 current** across native, genuine OPFS and cached read-only applications. Each cohort records 89 color snapshots and 18 synthetic widget results; all 60 current widget match fields pass. Baseline workflow/data checks passed while its expected color/override mismatches remain recorded explicitly.
- Each cohort used nine hidden windows, zero show/focus events, normal unforced shutdown under the unchanged ten-second shutdown deadline, no console/runtime/dialog failures, and a clean error audit including final teardown. No foreground UI, OS picker/clipboard, external URL launch, audio operation or policy change was used.
- Both cohorts acknowledge exactly seven bookmark configuration changes per writable fixture, zero in read-only. Complete final configuration, unknown fields, BOM/CRLF saved notes, cached blobs and independent dirty CodeMirror/session/selection/Undo/history are checked. The final controlled Undo cleans only the owned fixture.
- Before/current source archives each contain 1,307 inputs, checked by CRC, raw byte hash and normalized source hash. The native/WASM source stamps and CSS bytes match the accepted source. Seventeen earlier evidence receipts remain unchanged.
- Existing Git HEAD and empty index are retained, including all 2,075 original dirty status entries. No staging, commit, push, deployment or tracker remote sync.

Accepted source: `ba77a14fdefe3359a03281411f94631bfd69f210c28d17927ac0f5192fcd7e3f`; baseline: `23ccbbb41b565f802d674d3e291b1b3b393e5d969ba33b8309faa0840c85b270`. See [full evidence](evidence.json), [current source catalog](source.json), [baseline catalog](before-source.json), [before CSS](app-css.before.css), [current CSS](app-css.current.css) and [release manifest](release-manifest.json). This is local runtime evidence, not integration or deployment proof.

## Reproduction

Run from the `Code` checkout with existing dependencies, local .NET and Node. The controller creates fresh synthetic vault/profile directories; it never uses the user's vault. Keep its strict hidden host, origin/popup restrictions and normal shutdown checks. Never reuse an already populated output directory.

```powershell
& 'C:\Users\Ron\AppData\Local\Programs\GitNexus\node.exe' .runtime/semantic-feedback-colors-2026-12-29/check-apps.mjs candidate-2 actual-apps-review
& 'C:\Users\Ron\AppData\Local\Programs\GitNexus\node.exe' .runtime/semantic-feedback-colors-2026-12-29/check-apps.mjs candidate-2 before-apps-review --before
```

The baseline selects the accepted previous Bookmarks native/WASM artifacts. Current selects the accepted candidate-2 artifacts. A later source change requires fresh builds and a new campaign; do not overwrite sealed outputs. Controller, fixture, hidden host and probe snapshots are retained here for review; their runtime imports remain relative to the campaign and checkout. Reports retain exact fixture hashes, gestures, resolved colors, sessions and teardown results.

## Remaining work

`Slopsidian-v16.16` remains **open** for the broader shell/editor/Reading/dialog/widget fonts, spacing and default-theme comparison. The actual 420-pixel menu fits, but its surrounding split desktop workspace is visibly compressed and clipped; full responsive/mobile/DPI and physical-input acceptance remain open. Latest-upstream comparison, formal accessibility, real Bases/settings workflows and theme asset-loader/color-picker integration are not established by this bounded CSS pass.
