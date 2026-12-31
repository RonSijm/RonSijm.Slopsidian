# Saved inline reference source Ω

![[Target]] outside fence

```base
# Exact reference source Ω
opaque: {integer: 9007199254740993, spelling: 0012}
filters: file.inFolder("Rows")
formulas:
  Old: "amount * 2" # definition kept
  Derived: 'formula.Old + formula[selector]' # dependent kept
  Target: 'file("Target").properties.score'
  Child: 'file("Tree/Child").properties.score'
  Row: file
  Has: 'formula.Row.hasProperty("amount")'
  Via: formula.Row.properties.amount
properties:
  formula.Old: {displayName: "Computed Ω"}
views:
  - type: table
    name: Main
    order: [file.name, formula.Old, formula.Derived, formula.Target, formula.Child, formula.Has, formula.Via]
    sort: [{property: file.name, direction: ASC}]
    summaries: {formula.Derived: Sum}
# Tail Ω
```

# Markdown tail Ω
