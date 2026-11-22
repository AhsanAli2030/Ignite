

## Figures and tables
Sections can also hold, when the facts really are this shape:
- `columns` with `items`: a real table. `columns` names its columns (`["Stock", "Sold by", "Price"]`), and each item gives one value per column, in order, or keyed by the column's name. For comparing things, `"yes"` and `"no"` draw a tick and a dash.
- `data`: the rows of one chart, each a set of strings, for example `[{ "label": "Jan", "value": "48" }, { "label": "Feb", "value": "52" }]`. Write the figures as they are read: "£1,200", "48K", "72%". Only for a section of `kind` stats, features or custom.

A chart states numbers, so it needs real ones. Use figures the brief gives, exactly. If the brief has none, either leave the chart out, which is usually right, or list `"data"` in the section's `samples`.
