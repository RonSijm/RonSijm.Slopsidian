# Slopsidian project tracking

This source checkout uses the existing external Beads workspace:

`D:\Source\RonSijm\Beads\Slopsidian`

Use that tracker for task status, remaining work and dependencies. Do not initialize
another tracker in this checkout or change the existing database mode. Verify the
target and load its instructions before working:

```powershell
bd -C 'D:\Source\RonSijm\Beads\Slopsidian' --readonly --sandbox info --json
bd -C 'D:\Source\RonSijm\Beads\Slopsidian' --readonly --sandbox prime
```

Follow the installed Beads workflow and the external workspace's `AGENTS.md`.
For continuation, check assigned/in-progress work before selecting a new task.
Use supported noninteractive Beads Viewer robot commands for planning, and verify
recommendations against `bd` before claiming work. Use the Go `bd` CLI for changes.

The initial roadmap backfill is recorded in `Slopsidian-q4r`. Closed backfill
issues represent bounded delivered capabilities, not complete Obsidian parity.
`Docs/Project/ROADMAP.md`, `Docs/FEATURE-PARITY.md` and the feature pages retain
historical scope and evidence; Beads is the current work queue. Older dated
"remaining" notes can be superseded by later acceptance records.

The implemented inline Bases panels have a separate acceptance/documentation
closeout task, `Slopsidian-dej.17`. Check its current status; do not recreate those
panels from an older gap.
